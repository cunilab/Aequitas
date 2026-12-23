#!/usr/bin/env bash
set -euo pipefail

public=${SMOKE_BASE_URL:-https://aequitas.andresholivin.tech}
suffix=${SMOKE_WORKER_SUFFIX:-}

curl_common=(--silent --show-error --max-time 20)

get() {
  curl --fail --retry 5 --retry-all-errors --retry-delay 2 "${curl_common[@]}" "$1"
}

# One try, for the checks that until_current repeats.
fetch() {
  curl --fail "${curl_common[@]}" "$1"
}

# A new deploy takes a few seconds to reach every address, which can still answer with the previous build.
# Repeats the command for about 30 seconds; the last run fails the script, with its output.
until_current() {
  local attempt
  for attempt in 1 2 3 4 5 6; do
    "$@" && return 0
    sleep 5
  done
  "$@"
}

# The address answers with exactly this file.
same_file() {
  fetch "$1" | cmp - "$2"
}

# The first stylesheet or script a page names is the one in this build. The page is read again each time,
# because a page from the previous build names the previous files.
same_asset() {
  local origin=$1 app=$2 prefix=$3 page=$4 extension=$5 html pattern asset
  pattern="\"($prefix/_next/static/[^\"]+\.$extension)\""
  html=$(fetch "$page") || return 1
  [[ $html =~ $pattern ]] || return 1
  asset=${BASH_REMATCH[1]}
  same_file "$origin$asset" "apps/$app/.open-next/assets${asset#"$prefix"}"
}

expect_missing() {
  test "$(curl "${curl_common[@]}" --output /dev/null --write-out '%{http_code}' "$1")" = 404
}

expect_access_login() {
  local attempt headers code location
  for attempt in 1 2 3 4 5; do
    headers=$(curl "${curl_common[@]}" --dump-header - --output /dev/null "$1" || true)
    code=$(printf '%s\n' "$headers" | awk 'BEGIN{c=""} /^HTTP/{c=$2} END{print c}')
    location=$(printf '%s\n' "$headers" | awk 'tolower($1)=="location:"{print $2}' | tr -d '\r')
    if [[ $code == 302 && $location == *andresholivin.cloudflareaccess.com* ]]; then
      return 0
    fi
    sleep 2
  done
  printf 'expected 302 to andresholivin.cloudflareaccess.com for %s, got %s\n' "$1" "${code:-none}" >&2
  return 1
}

check_assets() {
  local extension

  for extension in css js; do
    until_current same_asset "$1" "$2" "$3" "$4" "$extension"
  done
}

check_web() {
  local html
  html=$(get "$1/")
  [[ $html == *'Pembukuan perusahaan yang seimbang, dari jurnal sampai laporan.'* ]]
  [[ $html == *'href="/docs"'* ]]
  check_assets "$1" web '' "$1/"
  html=$(get "$1/en")
  [[ $html == *'<html lang="en"'* && $html == *'href="/docs/en"'* ]]
  get "$1/tax" > /dev/null
  check_pages "$1"
}

# The pages are files that worker.mjs picks: by the language cookie, with one page for every journal id.
check_pages() {
  local id=00000000-0000-4000-8000-000000000000 journal=apps/web/.open-next/assets/cdn-cgi/pages/id/journal/_ file
  [[ $(get "$1/dashboard") == *'<html lang="id"'* ]]
  [[ $(curl --fail "${curl_common[@]}" --cookie aequitas_locale=en "$1/dashboard") == *'<html lang="en"'* ]]
  get "$1/journal/$id" > /dev/null
  get "$1/journal/bukan-id" > /dev/null
  curl --fail "${curl_common[@]}" --head "$1/login" > /dev/null
  expect_missing "$1/tidak-ada"
  expect_missing "$1/cdn-cgi/pages/id/dashboard.html"
  [[ $(curl "${curl_common[@]}" --output /dev/null --write-out '%{http_code}' "$1/reports") == 307 ]]
  # Assets store a name with `$` encoded; the Worker must still answer the address the browser asks for.
  file=$(cd "$journal" && printf '%s\n' __next.*'$d$id'*.txt | head -1)
  until_current same_file "$1/journal/$id/$file" "$journal/$file"
}

check_docs() {
  local html
  html=$(get "$1/docs?smoke=1")
  [[ $html == *'Dokumentasi Aequitas'* ]]
  html=$(get "$1/docs/id/user-guide/sign-in")
  [[ $html == *'<html lang="id"'* ]]
  html=$(get "$1/docs/en")
  [[ $html == *'Aequitas Documentation'* ]]
  [[ $(curl "${curl_common[@]}" --output /dev/null --write-out '%{http_code}' "$1/docs/user-guide/sign-in") == 308 ]]
  html=$(get "$1/docs/en/user-guide/sign-in")
  [[ $html == *'Sign-in is the password only.'* ]]
  check_assets "$1" docs /docs "$1/docs/en/user-guide/sign-in"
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
  expect_missing "$public/dev-docs"
  expect_missing "$public/dev-docs/development/auth-architecture"
  printf 'Smoke checks passed for %s and all three workers.dev endpoints\n' "$public"
else
  expect_access_login "$public/dev-docs"
  expect_access_login "$public/dev-docs/development/auth-architecture"
  printf 'Smoke checks passed for %s\n' "$public"
fi
