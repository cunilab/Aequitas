# reporting (`aequitas-api`)

- **Purpose:** HTTP transport handlers and DTOs for financial statements and reports.
- **Start reading:** `mod.rs` (add one concept per file as HTTP handlers are implemented).
- **May depend on:** `aequitas_core::reporting`, `aequitas_store::reporting`, and approved HTTP crates.
- **Must not depend on:** `apps/web` or bypass `aequitas_core` reporting rules.
