# 12. Glossary

| Term               | Meaning                                                                           |
| ------------------ | --------------------------------------------------------------------------------- |
| Signed URL         | A request path whose first segment is an HMAC-SHA256 signature of the rest        |
| Processing options | The `/`-delimited `code:arg` segments that say how to resize, crop and encode     |
| Source             | The original image, named in the URL as plain text or base64                      |
| Cache key          | The hash that addresses a processed image in the storage backend                  |
| Storage backend    | Where processed images are kept: `LOCAL_FS` or `S3` (alias `MINIO`)               |
| Cold cache         | A request whose result is not yet stored, so the service fetches and processes it |
| Warm cache         | A request for an image already processed, answered with a redirect                |
