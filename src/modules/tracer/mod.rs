#[cfg(feature = "otel")]
mod http_metrics;
#[cfg(feature = "otel")]
mod init;

#[cfg(feature = "otel")]
pub use init::init_tracing;

#[cfg(feature = "otel")]
pub use http_metrics::HttpMetricsLayer;
