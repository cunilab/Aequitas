# ledger (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for general ledger and trial balance queries.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::ledger`, `aequitas_store::ledger`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` ledger rules.
