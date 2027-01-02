import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/auth/session.ts';
import { isElectionTypeId, LOCAL_VOTE_TYPES } from '#lib/electionTypeId.ts';
import { isIsoDate } from '#lib/isoDate.ts';
import { startCrawl, startCrawlAllDates } from '#lib/server/crawl-runner/index.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	requireAdmin(locals);

	const body = await request.json();
	const date = typeof body.date === 'string' ? body.date : '';
	const electionTypeId = Number(body.electionTypeId);
	// Missing/invalid input falls through to startCrawl's own default+clamp rather than rejecting here —
	// this field is a performance knob, not a required one.
	const parallel = Number.isFinite(Number(body.parallel)) ? Number(body.parallel) : undefined;
	const fullRun = body.fullRun === true;

	// Only adds what is missing: deleting every election of a type at once is not offered.
	if (body.allDates === true) {
		if (!LOCAL_VOTE_TYPES.includes(electionTypeId) || fullRun)
			return Response.json({ started: false, reason: 'missing_fields' }, { status: 400 });
		return Response.json(await startCrawlAllDates({ electionTypeId, parallel }));
	}

	if (!isIsoDate(date) || !isElectionTypeId(electionTypeId)) {
		return Response.json({ started: false, reason: 'missing_fields' }, { status: 400 });
	}

	const result = await startCrawl({ date, electionTypeId, parallel, fullRun });
	return Response.json(result);
};
