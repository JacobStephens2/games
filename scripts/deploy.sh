#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
# The rsync destination. Override it on the web host itself, which has no SSH key for its own login:
# DEPLOY_TARGET=/var/www/fun.stephens.page/ npm run deploy
target=${DEPLOY_TARGET:-jacob@stephens.page:/var/www/fun.stephens.page/}

# --delete must keep every live URL and the harness while any page still uses it (ADR 0003).
legacy=false
for dir in sunset-claim supply-line ice-cut order-ledger; do
  if [ ! -f "$repo_root/dist/$dir/index.html" ]; then
    echo "deploy: dist/$dir is missing; refusing to delete it from $target" >&2
    exit 1
  fi
  if [ ! -f "$repo_root/src/$dir/index.html" ]; then legacy=true; fi
done
if [ "$legacy" = true ] && [ ! -d "$repo_root/dist/shared" ]; then
  echo "deploy: dist/shared is missing; refusing to delete it from $target" >&2
  exit 1
fi

exec rsync -av --delete -- "$repo_root/dist/" "$target"
