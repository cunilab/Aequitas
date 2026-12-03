# journal (`aequitas-store`)

- **Purpose:** Persistence repositories for general journal entries and lines.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::journal` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
