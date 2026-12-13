#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
exec rsync -av --delete -- "$repo_root/prototypes/" jacob@stephens.page:/var/www/fun.stephens.page/
