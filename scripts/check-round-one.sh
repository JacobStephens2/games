#!/bin/sh
set -eu

# Run from the repo root. All four URLs stay live during graduation (ADR 0003).
legacy=""
for dir in sunset-claim supply-line ice-cut order-ledger; do
  if [ ! -f "dist/$dir/index.html" ]; then
    echo "dist/$dir is missing its index.html" >&2
    exit 1
  fi
  if [ ! -f "src/$dir/index.html" ]; then legacy="$legacy $dir"; fi
done

if [ -n "$legacy" ]; then
  if [ ! -d dist/shared ]; then
    echo "dist/shared is missing" >&2
    exit 1
  fi
  if [ "${1:-}" = "--compare" ]; then
    for dir in $legacy shared; do
      diff -qr "prototypes/$dir" "dist/$dir"
    done
  fi
fi
