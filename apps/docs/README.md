# @aequitas/docs

Independent Next.js + Fumadocs documentation app for Aequitas, compiled at build time (`fumadocs-mdx`) and deployed to Cloudflare Workers via `@opennextjs/cloudflare`.

- **Start reading:** `wrangler.jsonc`, `open-next.config.ts`, `source.config.ts`, `src/lib/docs_source.ts`, and `content/docs/index.mdx`.
- **May depend on:** `fumadocs-core`, `fumadocs-ui`, `fumadocs-mdx`, `next`, `@opennextjs/cloudflare`, and `content/docs/`.
- **Must not depend on:** `apps/web` accounting state, Rust backend crates (`crates/*`, `apps/api`), runtime filesystem reads in `workerd`, or unapproved DB/service bindings.
