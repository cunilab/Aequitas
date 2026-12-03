# aequitas-api

Cloudflare Workers Rust HTTP entrypoint (`workers-rs`) for Aequitas.

- **Start reading:** `src/lib.rs` (`#[event(fetch)]`), `wrangler.jsonc`, then the target area under `src/<area>/README.md`.
- **May depend on:** `aequitas-core`, `aequitas-store`, `worker`, and approved serverless/HTTP crates.
- **Must not depend on:** Frontend code (`apps/web`), native Linux/TCP socket servers, or expose `Env` secrets to clients.
