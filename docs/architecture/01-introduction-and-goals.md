# 1. Introduction and goals

EmgR is an imgproxy-compatible image resizing service in Rust (Axum and Tokio).
It fetches a source image and resizes it as an HMAC-signed URL says. It caches
the result to a storage backend and redirects the caller to the cached bytes.
The crate is `emgr`: a service, never published to crates.io.

## Quality goals

| Goal       | What it means                                                                          | Where it is measured or checked                              |
| ---------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Fast       | A warm cache answers in under a millisecond; cold-cache work is measured, not claimed  | [Section 10](10-quality-requirements.md), `.bench-baseline/` |
| Safe       | A request without a valid signature is refused; the process fails closed without a key | [Security boundary](security-codecs-and-cache-keys.md)       |
| Compatible | The URL grammar follows imgproxy's, and each divergence is documented                  | [API reference](../user-guide/api-reference.md)              |
| Documented | Every environment variable the code reads is in the configuration page                 | `.github/scripts/check_env_docs.py`, in CI                   |

## Stakeholders

- **Operators** who deploy it with Docker or the Helm chart.
- **Developers** whose apps build signed URLs for it.
- **Contributors** ([contributing](../development/contributing.md)).
