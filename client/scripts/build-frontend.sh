#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")/.."

case "${1:-build}" in
  prepare|build) ;;
  *) printf 'Usage: %s [prepare|build]\n' "$0" >&2; exit 2 ;;
esac

require() {
  local message=$1
  shift
  if ! "$@"; then
    printf '%s\n' "$message" >&2
    exit 1
  fi
}

require 'Expected a non-empty bun.lock.' test -s bun.lock
require 'Expected a non-empty package.json.' test -s package.json
for lockfile in package-lock.json npm-shrinkwrap.json pnpm-lock.yaml yarn.lock bun.lockb; do
  require "Unexpected dependency lockfile: $lockfile" test ! -e "$lockfile"
done
require 'Expected Node.js v24.23.0.' test "$(node --version)" = v24.23.0
require 'Expected Bun 1.4.5.' test "$(bun --version)" = 1.4.5
require 'Unexpected Bun revision.' test "$(bun -e 'console.log(Bun.revision)')" = a7733435cf40429e3b35c36072769df2052b80f1
require 'Unexpected frontend package configuration.' node -e '
  const manifest = require("./package.json");
  const valid = manifest.engines?.node === "24.23.0" &&
    manifest.packageManager === "bun@1.4.5" &&
    manifest.scripts?.build === "ng build" &&
    manifest.scripts?.test === "ng test";
  process.exitCode = valid ? 0 : 1;
'

bun install --frozen-lockfile --ignore-scripts --registry https://registry.npmjs.org
bun audit
bun audit --prod

if [[ "${1:-build}" == build ]]; then
  bun run build --configuration production
fi
