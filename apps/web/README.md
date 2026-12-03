# @aequitas/web

Accounting-only Next.js App Router frontend for Aequitas adapted for Cloudflare Workers via `@opennextjs/cloudflare`, hosting shadcn/ui target primitives.

- **Start reading:** `wrangler.jsonc`, `open-next.config.ts`, `src/app/README.md`, and `src/<area>/README.md`.
- **May depend on:** HTTP APIs exposed by `apps/api`, `src/components/ui/`, and future workspace packages under `packages/` once promoted for reuse.
- **Must not depend on:** `apps/docs`, Rust crates directly, native TCP/filesystem assumptions at runtime, or unapproved DB/service bindings; keep server secrets in Worker `Env` only.
- **Pending choices:** React form library (React Hook Form vs TanStack Form) and shadcn/ui component installation await confirmation.
