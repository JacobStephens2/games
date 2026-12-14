#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
# The rsync destination. Override it on the web host itself, which has no SSH key for its own login:
# DEPLOY_TARGET=/var/www/fun.stephens.page/ npm run deploy
target=${DEPLOY_TARGET:-jacob@stephens.page:/var/www/fun.stephens.page/}

# --delete removes anything missing from dist/, so refuse to sync a bundle that lost a live Round 1 game
# (ADR 0001 keeps these URLs verbatim).
for dir in sunset-claim supply-line ice-cut order-ledger shared; do
  if [ ! -d "$repo_root/dist/$dir" ]; then
    echo "deploy: dist/$dir is missing; refusing to delete it from $target" >&2
    exit 1
  fi
done

exec rsync -av --delete -- "$repo_root/dist/" "$target"
