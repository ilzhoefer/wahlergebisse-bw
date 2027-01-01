// Rows per table of the E2E database, as JSON. Given an earlier output, compares instead and fails if
// a table that still exists has lost rows. Used by scripts/migration-upgrade.sh.
import postgres from 'postgres';
import { DATABASE_URL } from '../e2e/support/env.ts';

const sql = postgres(DATABASE_URL);
const tables = await sql<{ name: string }[]>`
	SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`;
const counts: Record<string, number> = {};
for (const { name } of tables)
	counts[name] = (await sql`SELECT count(*)::int AS n FROM ${sql(name)}`)[0].n;
await sql.end();

const before = process.argv[2];
if (!before) console.log(JSON.stringify(counts));
else {
	const old = (await Bun.file(before).json()) as Record<string, number>;
	if (!old.election_result) throw new Error('The previous release stored no results');
	const gone = Object.keys(old).filter((t) => !(t in counts));
	if (gone.length) console.log(`Tables no longer there: ${gone.join(', ')}`);
	// A migration that deletes rows on purpose has to be allowed for here.
	const lost = Object.keys(old).filter((t) => t in counts && counts[t] < old[t]);
	for (const t of lost) console.error(`✗ ${t}: ${old[t]} rows before, ${counts[t]} after`);
	if (lost.length) process.exit(1);
	console.log(`✓ no rows lost (${old.election_result} results, ${Object.keys(old).length} tables)`);
}
