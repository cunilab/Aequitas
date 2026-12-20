# @aequitas/docs

Independent Next.js + Fumadocs documentation app for Aequitas, compiled at build time (`fumadocs-mdx`) and deployed to Cloudflare Workers via `@opennextjs/cloudflare`.

- **Start reading:** `wrangler.jsonc`, `open-next.config.ts`, `source.config.ts`, `src/lib/docs_source.ts`, and `content/docs/index.mdx`.
- **May depend on:** `fumadocs-core`, `fumadocs-ui`, `fumadocs-mdx`, `next`, `@opennextjs/cloudflare`, and `content/docs/`.
- **Must not depend on:** `apps/web` accounting state, Rust backend crates (`crates/*`, `apps/api`), runtime filesystem reads in `workerd`, or unapproved DB/service bindings.

## Public guide languages

Write English pages as `page.mdx` and Indonesian translations as `page.id.mdx` alongside them. Use the same slug and stable anchors in each language. Indonesian opens at `/docs` and uses `/docs/id` for articles. English opens at `/docs/en`. Old English guide URLs redirect to their `/docs/en` equivalents. Set sidebar order with `meta.json` and translate its labels in `meta.id.json`. Internal development pages are English-only. In development, the Indonesian route falls back to the English text for a page without a translation.

## Capture user-guide screenshots

Use a running prototype with demo data. From the repository root, install Chromium and run the capture script. The base defaults to `http://localhost:3000`.

```sh
pnpm --filter @aequitas/docs exec playwright install chromium
pnpm --filter @aequitas/docs exec node scripts/capture-guide-shots.mjs
```

Set `GUIDE_BASE_URL` for a different prototype URL. Pass screenshot names after the script to capture a subset, for example `node scripts/capture-guide-shots.mjs sign-in dashboard` from `apps/docs`. Add entries to `scripts/guide-shots.json` with a unique filename stem, a route and an exact visible heading. Set `mobile` to also capture at 390×900. Desktop captures are 1440×900. The script writes compressed WebP images to `public/guide/`. In MDX, link to them under `/docs/guide/`.

The group lists are `scripts/guide-shots.g1.json`, `scripts/guide-shots.g2.json`, `scripts/guide-shots.g3.json`, and `scripts/guide-shots.g4.json`.
Interactive states (dialogs, errors, and role switches) were captured with temporary per-group scripts and are not reproduced by the shared script.
For the static routes, run `pnpm --filter @aequitas/docs exec node scripts/capture-guide-shots.mjs` from the repository root. The shared script reads `scripts/guide-shots.json`.
