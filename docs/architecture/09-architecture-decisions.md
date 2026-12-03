# 9. Architecture decisions

The decision records of this project are kept in the private context
repository. Each old path under `adr/` keeps a stub with the decision's title.

| ADR  | Decision                                                                                                          | Status                            |
| ---- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 0001 | Image processing engine (pure-Rust codecs vs. libvips FFI)                                                        | Proposed                          |
| 0002 | URL API shape — path-based signed URLs vs. OpenAPI codegen                                                        | Accepted and implemented          |
| 0003 | WebP vs. JPEG byte-size, re-measured on real photos at matched perceptual quality                                 | Informational                     |
| 0004 | AVIF vs. JPEG/WebP byte-size and encode-time, measured on real photos at matched perceptual quality               | Informational; superseded by 0005 |
| 0005 | AVIF vs. mozjpeg/WebP byte-size, encode-time and decode-time, re-measured against the encoders `emgr` ships today | Informational                     |
| 0006 | Removing every C/C++ dependency, and what it costs                                                                | Accepted                          |
| 0007 | Check the docs in CI now, move them later                                                                         | Accepted                          |
