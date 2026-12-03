# audit (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for reading audit trail records.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::audit`, `aequitas_store::audit`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` domain rules.
