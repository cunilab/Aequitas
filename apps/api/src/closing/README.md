# closing (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for period closing workflows.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::closing`, `aequitas_store::closing`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` lock invariants.
