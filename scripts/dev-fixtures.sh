#!/bin/sh
set -eu

# Give Void a separate project root so fixture routes never enter the normal dev server.
project="$(pwd -P)"
fixture_project="$(mktemp -d "${TMPDIR:-/tmp}/log-fixtures.XXXXXX")"
trap 'rm -rf "$fixture_project"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

cp -R build pages public src package.json tsconfig.json vite.config.ts void.config.ts "$fixture_project/"
ln -s "$project/node_modules" "$fixture_project/node_modules"

for article in fixtures/articles/*.dev.md; do
  destination="$fixture_project/pages/articles/${article##*/}"
  if [ -e "$destination" ]; then
    printf 'Fixture would overwrite a page: %s\n' "$article" >&2
    exit 1
  fi
  cp "$article" "$destination"
done

cd "$fixture_project"
"$project/node_modules/.bin/vp" dev "$@"
