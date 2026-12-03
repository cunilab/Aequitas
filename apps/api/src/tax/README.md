# tax (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for Indonesia tax workflows and exports.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::tax`, `aequitas_store::tax`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` tax rules.
