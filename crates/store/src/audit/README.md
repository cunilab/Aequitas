# audit (`aequitas-store`)

- **Purpose:** Persistence repositories and append-only storage for audit trail records.
- **Start reading:** `mod.rs` (add one concept per file as storage adapters are implemented).
- **May depend on:** `aequitas_core::audit` and approved storage/database crates.
- **Must not depend on:** `aequitas-api`, HTTP transport types, or `apps/web`.
