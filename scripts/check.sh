#!/usr/bin/env bash
# Runs all checks. With --link, it then reloads the mods that Herdr already links to this clone.
set -u

link=
case "$#:${1-}" in
  0:) ;;
  1:--link) link=1 ;;
  *) echo "usage: scripts/check.sh [--link]" >&2; exit 2 ;;
esac

cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d) || exit 1
trap 'rm -rf "$out"' EXIT

node_tests() {
  # Without files, node would look for tests itself.
  [ -e "$1" ] || { echo "no files match $1"; return 1; }
  node --test "$@"
}

lint() {
  [ -x node_modules/.bin/eslint ] || { echo "ESLint is not installed. Run npm ci."; return 1; }
  npm run --silent lint
}

hook_tests() {
  local t failed=0
  for t in */tests/hooks/*.test.sh; do
    "$t" || { echo "failed: $t"; failed=1; }
  done
  return "$failed"
}

mod_checks() {
  local m failed=0
  command -v herdr-app >/dev/null || { echo "skipped: herdr-app is not installed"; return 0; }
  for m in */mods/*; do
    herdr-app check "$m" || { echo "failed: $m"; failed=1; }
  done
  return "$failed"
}

# The checks run at the same time, so each one writes to its own file.
node_tests */tests/*/*.test.mjs >"$out/node" 2>&1 & node_pid=$!
lint >"$out/lint" 2>&1 & lint_pid=$!
hook_tests >"$out/hooks" 2>&1 & hooks_pid=$!
mod_checks >"$out/mods" 2>&1 & mods_pid=$!

failed=0
report() {
  local result=ok
  wait "$2" || { result=FAILED; failed=1; }
  echo "== $1: $result"
  cat "$out/$3"
}
report "node tests" "$node_pid" node
report "lint" "$lint_pid" lint
report "hook tests" "$hooks_pid" hooks
report "herdr-app check" "$mods_pid" mods

[ "$failed" = 0 ] || exit 1
[ -n "$link" ] || exit 0

echo "== link"
for m in */mods/*; do
  target=$HOME/.config/herdr-app/mods/${m##*/}
  if [ ! -L "$target" ]; then
    if [ -e "$target" ]; then echo "skipped $m: $target is not a link"
    else echo "skipped $m: $target does not exist"; fi
  elif [ ! "$target" -ef "$m" ]; then
    echo "skipped $m: $target points to $(readlink "$target")"
  elif ln -sfn "$PWD/$m" "$target"; then
    echo "linked $m"
  else
    failed=1
  fi
done
exit "$failed"
