# reporting (`aequitas-store`)

- **Purpose:** Persistence queries and snapshots backing financial statements and reports.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::reporting` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
