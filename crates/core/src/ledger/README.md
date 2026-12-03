# ledger (`aequitas-core`)

- **Purpose:** Pure domain rules for general ledger posting and trial balance aggregation (Codex / Libra).
- **Start reading:** `mod.rs` (add one concept per file as domain rules are implemented).
- **May depend on:** Rust standard library, `crate::accounts`, and `crate::journal`.
- **Must not depend on:** `aequitas-store`, `aequitas-api`, databases, HTTP frameworks, or `apps/web`.
