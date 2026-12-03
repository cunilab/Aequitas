# src/components/ui

Shared shadcn/ui base primitives for `apps/web` (`components.json` target).

- **Start reading:** Individual primitive files placed here by the shadcn CLI.
- **May depend on:** Styling tokens and UI utility primitives.
- **Must not depend on:** Product areas (`src/<area>/`), form libraries without confirmation, or backend crates.
- **Promotion rule:** Promote to `packages/ui` only when a second JS/TS app reuses these primitives.
