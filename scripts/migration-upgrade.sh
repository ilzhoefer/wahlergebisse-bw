#!/usr/bin/env bash
# Migrates and seeds the (empty) database at DATABASE_URL with the previous release, then migrates it
# with this checkout. CI runs it on every change; needs the git tags.
set -euo pipefail

previous=$(git describe --tags --abbrev=0 --match 'v*' --exclude '*-*' HEAD^ 2>/dev/null || true)
if [ -z "$previous" ]; then
	echo 'No earlier release, nothing to upgrade from.'
	exit 0
fi

old=$(mktemp -d)
trap 'git worktree remove --force "$old"' EXIT
git worktree add --detach "$old" "$previous"

echo "== $previous"
(
	cd "$old"
	bun install --frozen-lockfile
	bun --bun node_modules/drizzle-kit/bin.js migrate
	bun run db:seed
)

echo '== this checkout'
bun install --frozen-lockfile
bun --bun node_modules/drizzle-kit/bin.js migrate
bun run db:seed
