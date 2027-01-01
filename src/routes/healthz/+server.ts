import { json } from '@sveltejs/kit';
import { sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { APP_COMMIT, APP_VERSION } from '#lib/version.ts';
import type { RequestHandler } from './$types';

/** For the container health check: 200 while the app answers and reaches its database, 503 otherwise.
 * Also tells which build is running. */
export const GET: RequestHandler = async () => {
	const reachable = await db.execute(sql`select 1`).then(
		() => true,
		() => false
	);
	return json(
		{
			status: reachable ? 'ok' : 'database unreachable',
			version: APP_VERSION,
			commit: APP_COMMIT
		},
		{ status: reachable ? 200 : 503, headers: { 'Cache-Control': 'no-store' } }
	);
};
