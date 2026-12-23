# Aequitas

*Clarity through balance.*

Aequitas is an accounting and financial management project in the Cunilab ecosystem. It is designed for companies where multiple employees share responsibility for the books. The goal is to support their complete accounting cycle, from recording transactions in a shared journal to preparing company financial statements. Its broader vision is to turn financial transactions into structured, meaningful, and trustworthy financial knowledge, with room to grow into other areas of financial management.

## Name and identity

*Aequitas* is Latin for fairness, equity, and balance. The name follows Arcane Warren’s tradition of drawing on classical and mystical themes. The project’s guiding values are order, balance, truth, and integrity.

The proposed symbol is a pair of balanced scales. It reflects the central principle of double-entry bookkeeping: for every journal entry, total debits equal total credits.

## Proposed visual direction

Classical Roman forms and subtle arcane details give Aequitas an elegant, minimal, professional character. The palette is a starting point for design exploration.

| Color | Hex |
| --- | --- |
| Obsidian | `#111B19` |
| Emerald | `#28483E` |
| Antique Gold | `#C6AA73` |
| Parchment | `#E9D9B7` |

## Proposed modules

These working names map the accounting cycle and may evolve as the product takes shape.

| Working name | Accounting function |
| --- | --- |
| Ordo | Chart of accounts |
| Tabula | General journal |
| Codex | General ledger |
| Libra | Trial balance |
| Veritas | Financial statements |
| Sigillum | Period closing |
| Vestigium | Audit trail |

## Repository structure

Aequitas uses a telescopic monorepo layout: a small layer-only top level with the same seven working areas mirrored across every layer.

### Top-level layers

```text
crates/
  core/        Pure Rust domain rules (platform-independent; no DB, HTTP, or Worker runtime)
  store/       Rust persistence layer (platform-independent; depends only on core)
apps/
  api/         Rust Cloudflare Worker (`workers-rs` wasm fetch entrypoint; depends on core and store)
  web/         Accounting-only Next.js App Router frontend, built as static files for a small Cloudflare Worker, with shadcn/ui target
  docs/        Independent Next.js Fumadocs documentation app on Cloudflare Workers via OpenNext
```

Dependencies point inward only:

`apps/api -> crates/store -> crates/core` (enforced by Cargo crate boundaries), while `apps/web` sits outside the Rust backend and communicates over HTTP.

Locally, run the API Worker on port 8787 and the web app on port 3000. `next dev` rewrites `/api` to that Worker. The deployment note is in the private docs under Workers deployment. `pnpm test:api` runs the API integration tests against local D1.

The Secrets Store `default_secrets_store` already has `AEQUITAS_PASSWORD_PEPPER` and `AEQUITAS_RESEND_API_KEY` (scope `workers`, active). The API Worker binds them as `PASSWORD_PEPPER` and `RESEND_API_KEY`. Mail is sent from `Aequitas <noreply@andresholivin.tech>`. The domain `andresholivin.tech` is verified at Resend. The public site remains `https://aequitas.andresholivin.tech`.

Both `crates/core` and `crates/store` stay platform-independent with no native Linux/TCP server assumptions; Cloudflare bindings and secrets stay server-side in Worker `Env`. Shared JS/TS packages will be promoted under `packages/` only when reused by more than one app.

### Mirrored product areas

Each layer contains the same seven area folders (`src/<area>/`), each with a one-screen `README.md`:

| Area | Scope | Working module |
| --- | --- | --- |
| `accounts` | Chart of accounts and account classifications | Ordo |
| `journal` | General journal and double-entry postings | Tabula |
| `ledger` | General ledger and trial balance | Codex / Libra |
| `closing` | Period closing and period locks | Sigillum |
| `reporting` | Financial statements and statutory reporting | Veritas |
| `tax` | Indonesia tax calculations and compliance | — |
| `audit` | Immutable audit trail and activity history | Vestigium |

### Pending setup choices

- **React form library**: pending confirmation (React Hook Form vs TanStack Form, both supported by shadcn/ui).
- **Turborepo (`turbo.json`)**: proposed for JS/TS task graph (`build`, `typecheck`, `lint`) and local/remote caching across `apps/web`, `apps/docs`, and future `packages/*`; pending approval (currently using `pnpm -r` / `pnpm --filter`).
- **Database, storage, and lint tooling**: Cloudflare DB/service bindings, Rust HTTP router crates beyond `worker`, shadcn/ui component primitives, and boundary lint checks await approval.

## Releases and deployment

Merge deployable changes into `main`, then publish a GitHub Release for the intended commit. For a new version tag, use the full commit SHA:

```sh
gh release create v0.1.0 --target <commit-sha> --generate-notes
```

The [release workflow](.github/workflows/release.yml) checks out the release event's commit, verifies that it is reachable from `main`, and serializes deployment runs. It builds the Rust WebAssembly Worker and both OpenNext Workers with their static assets using the committed lockfiles. Wrangler records the release commit SHA in each Worker version message.

Configure these GitHub Actions settings for the Cloudflare account that owns the three Workers:

| Setting | Type | Value |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Repository variable | Cloudflare account ID |
| `CLOUDFLARE_WORKERS_SUBDOMAIN` | Repository variable | The account's subdomain, without `.workers.dev` |
| `CLOUDFLARE_API_TOKEN` | Repository secret | An expiring token with Workers Editor access for the three Aequitas Workers and zone read access for `andresholivin.tech` to deploy the custom domain |

See [Cloudflare Workers roles and permissions](https://developers.cloudflare.com/workers/authorization/) for resource-scoped tokens. If deployment stops partway through or the token expires, resolve the failure and rerun the same release workflow to deploy the same commit.

| Public URL | Smoke check |
| --- | --- |
| `https://aequitas.andresholivin.tech/` | The landing page and its generated CSS and JavaScript are served by the web Worker |
| `https://aequitas.andresholivin.tech/api/health` | The Rust Worker returns `200` with body `ok` |
| `https://aequitas.andresholivin.tech/docs` | The docs Worker serves the documentation index, nested pages, and generated CSS and JavaScript under `/docs/_next/static/` |

Each Worker is served at `https://<worker>.<subdomain>.workers.dev`. To repeat the checks locally from the repository root, run `build:worker` for `apps/web` and `apps/docs` at the deployed commit, set `CLOUDFLARE_WORKERS_SUBDOMAIN`, and run `bash scripts/smoke-workers.sh`.
