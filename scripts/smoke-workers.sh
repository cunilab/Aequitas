#!/usr/bin/env bash
set -euo pipefail

public=${SMOKE_BASE_URL:-https://aequitas.andresholivin.tech}
suffix=${SMOKE_WORKER_SUFFIX:-}

curl_common=(--silent --show-error --max-time 20)
if [[ -n ${CF_ACCESS_CLIENT_ID:-} && -n ${CF_ACCESS_CLIENT_SECRET:-} ]]; then
  curl_common+=(
    -H "CF-Access-Client-Id: ${CF_ACCESS_CLIENT_ID}"
    -H "CF-Access-Client-Secret: ${CF_ACCESS_CLIENT_SECRET}"
  )
fi

get() {
  curl --fail --retry 5 --retry-all-errors --retry-delay 2 "${curl_common[@]}" "$1"
}

expect_missing() {
  test "$(curl "${curl_common[@]}" --output /dev/null --write-out '%{http_code}' "$1")" = 404
}

check_assets() {
  local origin=$1 app=$2 prefix=$3 html=$4 extension pattern asset

  for extension in css js; do
    pattern="\"($prefix/_next/static/[^\"]+\.$extension)\""
    [[ $html =~ $pattern ]]
    asset=${BASH_REMATCH[1]}
    get "$origin$asset" | cmp - "apps/$app/.open-next/assets${asset#"$prefix"}"
  done
}

check_web() {
  local html
  html=$(get "$1/")
  [[ $html == *'Pembukuan perusahaan yang seimbang, dari jurnal sampai laporan.'* ]]
  check_assets "$1" web '' "$html"
}

check_docs() {
  local html
  html=$(get "$1/docs?smoke=1")
  [[ $html == *'Monorepo architecture and Cloudflare Workers runtime overview.'* ]]
  html=$(get "$1/docs/user-guide/sign-in")
  [[ $html == *'Sign-in is the password only.'* ]]
  check_assets "$1" docs /docs "$html"
  expect_missing "$1/docs/deployment/workers"
  expect_missing "$1/docs/development/auth-architecture"
}

test "$(get "$public/api/health?smoke=1")" = 'ok'
test "$(curl "${curl_common[@]}" --write-out '\n%{http_code}' "$public/api")" = $'{"error":"not_found"}\n404'
expect_missing "$public/health"
check_web "$public"
check_docs "$public"

if [[ -z $suffix ]]; then
  subdomain=${CLOUDFLARE_WORKERS_SUBDOMAIN:?Set CLOUDFLARE_WORKERS_SUBDOMAIN to the account workers.dev subdomain}
  api="https://aequitas-api.$subdomain.workers.dev"
  web="https://aequitas-web.$subdomain.workers.dev"
  docs="https://aequitas-docs.$subdomain.workers.dev"

  test "$(get "$api/health")" = 'ok'
  expect_missing "$api/"
  check_web "$web"
  [[ $(get "$docs/") == *'Open Documentation'* ]]
  check_docs "$docs"
  printf 'Smoke checks passed for %s and all three workers.dev endpoints\n' "$public"
else
  printf 'Smoke checks passed for %s\n' "$public"
fi
