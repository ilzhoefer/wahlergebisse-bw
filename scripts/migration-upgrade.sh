#!/usr/bin/env bash
# Lets the previous release fill a database with the E2E tests' elections (e2e/seed.setup.ts), then
# starts this checkout on it, which migrates it. Fails if that doesn't start, answers wrongly or lost
# rows. CI runs it on every change; needs the git tags and a Postgres at E2E_DATABASE_URL, whose
# database is dropped (see e2e/support/env.ts for the default).
set -euo pipefail

previous=$(git describe --tags --abbrev=0 --match 'v*' --exclude '*-*' HEAD^ 2>/dev/null || true)
if [ -z "$previous" ]; then
	echo 'No earlier release, nothing to upgrade from.'
	exit 0
fi

old=$(mktemp -d)
server=
cleanup() {
	[ -z "$server" ] || kill "$server" 2>/dev/null || true
	git worktree remove --force "$old"
}
trap cleanup EXIT
git worktree add --detach "$old" "$previous"

echo "== $previous: crawl the test elections"
(
	cd "$old"
	bun install --frozen-lockfile
	bunx playwright install ${CI:+--with-deps} --only-shell chromium
	bun run build
	bunx playwright test --project=seed
)
bun scripts/table-counts.ts >"$old/before.json"

echo '== this checkout: start on that database'
bun install --frozen-lockfile
bun run build
E2E_KEEP_DATABASE=1 bun e2e/support/server.ts &
server=$!
url=http://localhost:${E2E_PORT:-4011}
for _ in $(seq 1 60); do
	curl -sf "$url/healthz" >/dev/null && break
	kill -0 "$server" # it gave up: a migration failed
	sleep 1
done
bun run scripts/smoke.ts "$url"
bun scripts/table-counts.ts "$old/before.json"
