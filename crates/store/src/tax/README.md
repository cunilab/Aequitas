# tax (`aequitas-store`)

- **Purpose:** Persistence repositories for Indonesia tax records, rates, and filing artifacts.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::tax` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
