#!/bin/sh
# Runs every test of this repository: the tode mod's rules and link handler (node), and the
# installer against a throwaway home (python).
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(dirname "$here")

node --test "$here/core.test.mjs"

# link.js imports "herdr", which only exists inside the app: it is run from a scratch folder
# that has a stub of that module as a package.
work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
mkdir -p "$work/node_modules/herdr"
cp "$here/herdr-stub/index.js" "$here/herdr-stub/package.json" "$work/node_modules/herdr/"
cp "$repo/mods/tode/link.js" "$repo/mods/tode/core.js" "$here/link.test.mjs" "$work/"
printf '{ "type": "module" }\n' > "$work/package.json"
node --test "$work/link.test.mjs"

python3 -m unittest discover -s "$here" -p 'test_*.py'
