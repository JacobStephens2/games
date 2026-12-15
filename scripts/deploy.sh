#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
# The rsync destination. Override it on the web host itself, which has no SSH key for its own login:
# DEPLOY_TARGET=/var/www/games.stephens.page/ npm run deploy
target=${DEPLOY_TARGET:-jacob@stephens.page:/var/www/games.stephens.page/}

# --delete must keep the Catalog, every Genre Slice and their assets.
if ! node --experimental-strip-types "$repo_root/scripts/check-bundle.js"; then
  echo "deploy: incomplete bundle, refusing to sync to $target" >&2
  exit 1
fi

exec rsync -av --delete -- "$repo_root/dist/" "$target"
