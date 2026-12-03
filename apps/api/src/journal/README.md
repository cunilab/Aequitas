# journal (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for general journal entries.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::journal`, `aequitas_store::journal`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` double-entry checks.
