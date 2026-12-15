#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
# The rsync destination. Override it on the web host itself, which has no SSH key for its own login:
# DEPLOY_TARGET=/var/www/fun.stephens.page/ npm run deploy
target=${DEPLOY_TARGET:-jacob@stephens.page:/var/www/fun.stephens.page/}

# --delete must keep every live URL, its Preview and the harness while any page still uses it.
if ! (cd "$repo_root" && sh scripts/check-round-one.sh && node --experimental-strip-types scripts/check-previews.js); then
  echo "deploy: incomplete bundle, refusing to sync to $target" >&2
  exit 1
fi

exec rsync -av --delete -- "$repo_root/dist/" "$target"
