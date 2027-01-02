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

# The solo Codex game is released from its own private repository.
# The online games in /play/ are released from a private repository as well.
# The Catalog update dates are refreshed by a separate timer on the web host.
exec rsync -av --delete --exclude=/codex/ --exclude=/play/ --exclude=/catalog-data/ -- "$repo_root/dist/" "$target"
