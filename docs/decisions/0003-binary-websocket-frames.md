# 0003 — Binary WebSocket frames + appearance on first sight

**Status:** accepted · 2026-12

**Decision.** Per-tick state is sent as a compact little-endian binary frame (24 B/organism);
phenotypes are sent once per organism per connection as JSON. The client interpolates.

**Consequences.** ~150 KB/s per viewer at 500 organisms and 12 Hz. The server's tick rate is
independent of client count or frame rate.
