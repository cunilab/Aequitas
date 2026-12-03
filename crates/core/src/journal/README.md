# journal (`aequitas-core`)

- **Purpose:** Pure domain rules for general journal entries and debit/credit balance (Tabula).
- **Start reading:** `mod.rs` (add one concept per file as domain rules are implemented).
- **May depend on:** Rust standard library and `crate::accounts` domain identifiers.
- **Must not depend on:** `aequitas-store`, `aequitas-api`, databases, HTTP frameworks, or `apps/web`.
