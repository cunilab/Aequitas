# accounts (`aequitas-store`)

- **Purpose:** Persistence repositories and queries for the chart of accounts.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::accounts` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
