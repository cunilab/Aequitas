# accounts (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for the chart of accounts.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::accounts`, `aequitas_store::accounts`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` validation rules.
