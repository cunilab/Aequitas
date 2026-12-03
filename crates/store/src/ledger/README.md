# ledger (`aequitas-store`)

- **Purpose:** Persistence queries for general ledger balances and trial balance views.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::ledger` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
