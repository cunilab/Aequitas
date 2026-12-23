# @aequitas/web

Accounting-only Next.js App Router frontend for Aequitas on Cloudflare Workers, hosting shadcn/ui target primitives. `build:worker` builds the pages as static files, one set per language, and a small Worker picks the file.

- **Start reading:** `wrangler.jsonc`, `worker.mjs`, `build-pages.mjs`, `src/app/README.md`, and `src/<area>/README.md`.
- **May depend on:** HTTP APIs exposed by `apps/api`, `src/components/ui/`, and future workspace packages under `packages/` once promoted for reuse.
- **Must not depend on:** `apps/docs`, Rust crates directly, native TCP/filesystem assumptions at runtime, or unapproved DB/service bindings; keep server secrets in Worker `Env` only.
- **Pending choices:** React form library (React Hook Form vs TanStack Form) and shadcn/ui component installation await confirmation.
