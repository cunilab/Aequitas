#!/usr/bin/env bash
set -euo pipefail

subdomain=${CLOUDFLARE_WORKERS_SUBDOMAIN:?Set CLOUDFLARE_WORKERS_SUBDOMAIN to the account workers.dev subdomain}
api="https://aequitas-api.$subdomain.workers.dev"
web="https://aequitas-web.$subdomain.workers.dev"
docs="https://aequitas-docs.$subdomain.workers.dev"

get() {
  curl --fail --silent --show-error --retry 5 --retry-delay 2 --max-time 20 "$1"
}

test "$(get "$api/health")" = 'ok'
test "$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' "$api/")" = 404
[[ $(get "$web/") == *'Clarity through balance.'* ]]
[[ $(get "$docs/") == *'Open Documentation'* ]]
[[ $(get "$docs/docs") == *'Monorepo architecture and Cloudflare Workers runtime overview.'* ]]

for app in web docs; do
  assets="apps/$app/.open-next/assets"
  asset=$(find "$assets/_next/static" -type f -name '*.css' -print -quit)
  test -n "$asset"
  get "https://aequitas-$app.$subdomain.workers.dev/${asset#"$assets/"}" | cmp - "$asset"
done

printf 'Smoke checks passed for %s, %s, and %s\n' "$api" "$web" "$docs"
