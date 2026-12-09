# @aequitas/dev-docs

Private English technical docs. Content is `development/` and `deployment/`. Pages and assets are served at `https://aequitas.staging.andresholivin.tech/dev-docs`. A push to `main` deploys `aequitas-dev-docs-staging`. The release workflow does not deploy this app, and the production config has no `/dev-docs` routes. `workers_dev` and `preview_urls` stay false. Cloudflare Access covers the whole staging hostname.
