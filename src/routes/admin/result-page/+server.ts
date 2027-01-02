import { eq } from 'drizzle-orm';
import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/auth/session.ts';
import { db } from '#lib/server/db/index.ts';
import { cities } from '#lib/server/db/schema.ts';
import { importResultPage, parsePageUrl } from '#lib/server/scraper/resultPages.ts';
import { acquireTaskLock, releaseTaskLock } from '#lib/server/task-lock.ts';

/** Imports the result page whose address the admin typed in. Answers with `importResultPage`'s outcome,
 * or why it didn't get that far. */
export const POST: RequestHandler = async ({ request, locals }) => {
	requireAdmin(locals);

	const { url } = await request.json();
	const page = typeof url === 'string' ? parsePageUrl(url.trim()) : null;
	const [city] = page
		? await db.select().from(cities).where(eq(cities.ags, page.ags)).limit(1)
		: [];
	if (!page || !city) return Response.json({ outcome: 'bad_url' }, { status: 400 });

	if (!acquireTaskLock()) return Response.json({ outcome: 'already_running' });
	try {
		const outcome = await importResultPage(db, page, { ...city, ags: page.ags });
		return Response.json({ outcome, name: city.name, date: page.date });
	} catch (err) {
		console.error(`result page ${page.base}:`, err);
		return Response.json({ outcome: 'unreachable' });
	} finally {
		releaseTaskLock();
	}
};
