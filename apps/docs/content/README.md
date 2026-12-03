# content/docs

Fumadocs MDX documentation source root (`content/docs/*.mdx`) compiled at build time via `source.config.ts`.

- **Start reading:** `content/docs/index.mdx` and `source.config.ts`.
- **May depend on:** MDX content and shared docs components only.
- **Must not depend on:** Feature area state in `apps/web`, runtime filesystem reads in `workerd`, or backend crates.
