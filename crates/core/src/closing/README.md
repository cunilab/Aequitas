# closing (`aequitas-core`)

- **Purpose:** Pure domain rules for accounting period closing and lock invariants (Sigillum).
- **Start reading:** `mod.rs` (add one concept per file as domain rules are implemented).
- **May depend on:** Rust standard library and sibling core domain types where explicitly needed.
- **Must not depend on:** `aequitas-store`, `aequitas-api`, databases, HTTP frameworks, or `apps/web`.
