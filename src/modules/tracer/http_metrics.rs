//! HTTP server metrics as a tower layer, on the OpenTelemetry 0.33 API.
//!
//! This is a trimmed port of the layer in `axum-otel-metrics` 0.14.1 (MIT,
//! Copyright (c) ttys3, <https://github.com/ttys3/axum-otel-metrics>). That crate
//! requires `opentelemetry` ^0.32 and cannot take a 0.33 meter provider, so the
//! layer lives here until a release supports 0.33 (see `Cargo.toml`). It records
//! the same four instruments with the same names, units and attributes:
//! `http.server.request.duration`, `http.server.request.body.size`,
//! `http.server.response.body.size` and `http.server.active_requests`.
//! Dropped from the original: custom bucket and TLS settings, which nothing here
//! sets.

use axum::extract::MatchedPath;
use axum::http::{self, Request, Response};
use http_body::Body as HttpBody;
use opentelemetry::KeyValue;
use opentelemetry::metrics::{Histogram, MeterProvider, UpDownCounter};
use opentelemetry_semantic_conventions::attribute::{
    HTTP_REQUEST_METHOD, HTTP_RESPONSE_STATUS_CODE, HTTP_ROUTE, SERVER_ADDRESS, URL_SCHEME,
};
use opentelemetry_semantic_conventions::metric::{
    HTTP_SERVER_ACTIVE_REQUESTS, HTTP_SERVER_REQUEST_BODY_SIZE, HTTP_SERVER_REQUEST_DURATION,
    HTTP_SERVER_RESPONSE_BODY_SIZE,
};
use pin_project_lite::pin_project;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::task::{Context, Poll, ready};
use std::time::Instant;
use tower::{Layer, Service};

/// Bucket boundaries in seconds, from the OpenTelemetry HTTP semantic conventions.
const DURATION_BUCKETS: &[f64] = &[
    0.005, 0.01, 0.025, 0.05, 0.075, 0.1, 0.25, 0.5, 0.75, 1.0, 2.5, 5.0, 7.5, 10.0,
];

const KB: f64 = 1024.0;
const MB: f64 = 1024.0 * KB;

/// Bucket boundaries in bytes for request and response bodies.
const SIZE_BUCKETS: &[f64] = &[
    KB,
    2.0 * KB,
    5.0 * KB,
    10.0 * KB,
    100.0 * KB,
    500.0 * KB,
    MB,
    2.5 * MB,
    5.0 * MB,
    10.0 * MB,
];

type Skipper = Arc<dyn Fn(&str) -> bool + Send + Sync>;

struct Instruments {
    req_duration: Histogram<f64>,
    req_body_size: Histogram<u64>,
    res_body_size: Histogram<u64>,
    req_active: UpDownCounter<i64>,
    skip: Skipper,
}

/// Tower layer that records HTTP server metrics.
#[derive(Clone)]
pub struct HttpMetricsLayer {
    state: Arc<Instruments>,
}

impl HttpMetricsLayer {
    /// Builds the instruments on `provider`. Requests whose matched route makes
    /// `skip` return `true` are not recorded (the active-request gauge still is).
    pub fn new<P>(provider: &P, skip: impl Fn(&str) -> bool + Send + Sync + 'static) -> Self
    where
        P: MeterProvider,
    {
        let meter = provider.meter("emgr-http");
        let state = Instruments {
            req_duration: meter
                .f64_histogram(HTTP_SERVER_REQUEST_DURATION)
                .with_unit("s")
                .with_description("Duration of HTTP server requests.")
                .with_boundaries(DURATION_BUCKETS.to_vec())
                .build(),
            req_body_size: meter
                .u64_histogram(HTTP_SERVER_REQUEST_BODY_SIZE)
                .with_unit("By")
                .with_description("Size of HTTP server request bodies.")
                .with_boundaries(SIZE_BUCKETS.to_vec())
                .build(),
            res_body_size: meter
                .u64_histogram(HTTP_SERVER_RESPONSE_BODY_SIZE)
                .with_unit("By")
                .with_description("Size of HTTP server response bodies.")
                .with_boundaries(SIZE_BUCKETS.to_vec())
                .build(),
            req_active: meter
                .i64_up_down_counter(HTTP_SERVER_ACTIVE_REQUESTS)
                .with_unit("{request}")
                .with_description("Number of active HTTP server requests.")
                .build(),
            skip: Arc::new(skip),
        };
        Self {
            state: Arc::new(state),
        }
    }
}

/// Tower service produced by [`HttpMetricsLayer`].
#[derive(Clone)]
pub struct HttpMetrics<S> {
    state: Arc<Instruments>,
    service: S,
}

impl<S> Layer<S> for HttpMetricsLayer {
    type Service = HttpMetrics<S>;

    fn layer(&self, service: S) -> Self::Service {
        HttpMetrics {
            state: self.state.clone(),
            service,
        }
    }
}

/// Low-cardinality method label: methods outside the well-known set are
/// `_OTHER`, so a client cannot inflate the label's cardinality.
fn method_label(method: &http::Method) -> &'static str {
    match *method {
        http::Method::GET => "GET",
        http::Method::POST => "POST",
        http::Method::PUT => "PUT",
        http::Method::DELETE => "DELETE",
        http::Method::HEAD => "HEAD",
        http::Method::OPTIONS => "OPTIONS",
        http::Method::CONNECT => "CONNECT",
        http::Method::PATCH => "PATCH",
        http::Method::TRACE => "TRACE",
        _ => "_OTHER",
    }
}

/// `https` when a proxy says so in a forwarded header, else `http`.
fn url_scheme<T>(req: &Request<T>) -> &'static str {
    let headers = req.headers();
    let forwarded = headers
        .get("X-Forwarded-Proto")
        .or_else(|| headers.get("X-Forwarded-Protocol"))
        .or_else(|| headers.get("X-Url-Scheme"))
        .and_then(|v| v.to_str().ok());
    let https = match forwarded {
        Some(s) => s.eq_ignore_ascii_case("https"),
        None => headers.get("X-Forwarded-Ssl").and_then(|v| v.to_str().ok()) == Some("on"),
    };
    if https { "https" } else { "http" }
}

pin_project! {
    /// Response future of [`HttpMetrics`].
    pub struct ResponseFuture<F> {
        #[pin]
        inner: F,
        start: Instant,
        state: Arc<Instruments>,
        path: Arc<str>,
        method: &'static str,
        url_scheme: &'static str,
        host: Arc<str>,
        req_body_size: u64,
        completed: bool,
    }

    impl<F> PinnedDrop for ResponseFuture<F> {
        fn drop(this: Pin<&mut Self>) {
            let this = this.project();
            // Dropped before completing (client disconnect, timeout, shutdown):
            // `poll` never ran its decrement, so do it here or
            // `http.server.active_requests` drifts upwards for good.
            if !*this.completed {
                this.state.req_active.add(
                    -1,
                    &[
                        KeyValue::new(HTTP_REQUEST_METHOD, *this.method),
                        KeyValue::new(URL_SCHEME, *this.url_scheme),
                    ],
                );
            }
        }
    }
}

impl<S, R, ResBody> Service<Request<R>> for HttpMetrics<S>
where
    S: Service<Request<R>, Response = Response<ResBody>>,
    ResBody: HttpBody,
{
    type Response = S::Response;
    type Error = S::Error;
    type Future = ResponseFuture<S::Future>;

    fn poll_ready(&mut self, cx: &mut Context<'_>) -> Poll<Result<(), Self::Error>> {
        self.service.poll_ready(cx)
    }

    fn call(&mut self, req: Request<R>) -> Self::Future {
        let scheme = url_scheme(&req);
        let method = method_label(req.method());
        let path: Arc<str> = req
            .extensions()
            .get::<MatchedPath>()
            .map_or_else(|| Arc::from(""), |p| Arc::from(p.as_str()));
        let host: Arc<str> = Arc::from(
            req.headers()
                .get(http::header::HOST)
                .and_then(|h| h.to_str().ok())
                .unwrap_or("unknown"),
        );
        let req_body_size = req
            .headers()
            .get(http::header::CONTENT_LENGTH)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);

        let start = Instant::now();
        let inner = self.service.call(req);

        // Incremented only after the inner `call` returned, so a panic there
        // cannot leak a `+1`; `poll` or `PinnedDrop` balances every other exit.
        self.state.req_active.add(
            1,
            &[
                KeyValue::new(HTTP_REQUEST_METHOD, method),
                KeyValue::new(URL_SCHEME, scheme),
            ],
        );

        ResponseFuture {
            inner,
            start,
            state: self.state.clone(),
            path,
            method,
            url_scheme: scheme,
            host,
            req_body_size,
            completed: false,
        }
    }
}

impl<F, B: HttpBody, E> Future for ResponseFuture<F>
where
    F: Future<Output = Result<Response<B>, E>>,
{
    type Output = Result<Response<B>, E>;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let this = self.project();
        let result = ready!(this.inner.poll(cx));

        this.state.req_active.add(
            -1,
            &[
                KeyValue::new(HTTP_REQUEST_METHOD, *this.method),
                KeyValue::new(URL_SCHEME, *this.url_scheme),
            ],
        );
        // From here on the cancellation guard in `PinnedDrop` stays silent.
        *this.completed = true;

        let response = match result {
            Ok(response) => response,
            Err(err) => return Poll::Ready(Err(err)),
        };

        if (this.state.skip)(this.path.as_ref()) {
            return Poll::Ready(Ok(response));
        }

        let latency = this.start.elapsed().as_secs_f64();
        let status = i64::from(response.status().as_u16());
        let res_body_size = response.body().size_hint().upper().unwrap_or(0);

        let labels = [
            KeyValue::new(HTTP_REQUEST_METHOD, *this.method),
            KeyValue::new(HTTP_ROUTE, this.path.clone()),
            KeyValue::new(HTTP_RESPONSE_STATUS_CODE, status),
            KeyValue::new(SERVER_ADDRESS, this.host.clone()),
            KeyValue::new(URL_SCHEME, *this.url_scheme),
        ];
        this.state
            .req_body_size
            .record(*this.req_body_size, &labels);
        this.state.res_body_size.record(res_body_size, &labels);
        this.state.req_duration.record(latency, &labels);

        Poll::Ready(Ok(response))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::Router;
    use axum::body::Body;
    use axum::routing::get;
    use opentelemetry_sdk::metrics::data::{AggregatedMetrics, MetricData};
    use opentelemetry_sdk::metrics::{InMemoryMetricExporter, PeriodicReader, SdkMeterProvider};
    use tower::ServiceExt;

    async fn send(app: Router, uri: &str) {
        let req = Request::builder().uri(uri).body(Body::empty()).unwrap();
        app.oneshot(req).await.unwrap();
    }

    fn histogram_counts(exporter: &InMemoryMetricExporter, name: &str) -> Vec<(String, u64)> {
        let mut found = Vec::new();
        for resource in exporter.get_finished_metrics().unwrap() {
            for scope in resource.scope_metrics() {
                for metric in scope.metrics().filter(|m| m.name() == name) {
                    if let AggregatedMetrics::F64(MetricData::Histogram(h)) = metric.data() {
                        for point in h.data_points() {
                            let route = point
                                .attributes()
                                .find(|kv| kv.key.as_str() == HTTP_ROUTE)
                                .map(|kv| kv.value.to_string())
                                .unwrap_or_default();
                            found.push((route, point.count()));
                        }
                    }
                }
            }
        }
        found
    }

    #[tokio::test]
    async fn records_duration_per_route_and_skips_health() {
        let exporter = InMemoryMetricExporter::default();
        let provider = SdkMeterProvider::builder()
            .with_reader(PeriodicReader::builder(exporter.clone()).build())
            .build();
        let layer = HttpMetricsLayer::new(&provider, |p: &str| p.starts_with("/health"));
        let app = Router::new()
            .route("/health", get(|| async { "ok" }))
            .route("/items/{id}", get(|| async { "item" }))
            .layer(layer);

        send(app.clone(), "/items/1").await;
        send(app.clone(), "/items/2").await;
        send(app, "/health").await;
        provider.force_flush().unwrap();

        let counts = histogram_counts(&exporter, HTTP_SERVER_REQUEST_DURATION);
        assert_eq!(counts, vec![("/items/{id}".to_string(), 2)]);
    }
}
