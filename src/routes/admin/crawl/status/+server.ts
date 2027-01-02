import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/auth/session.ts';
import { getCurrentState, subscribeToCrawl } from '#lib/server/crawl-runner/index.ts';
import { stateStream } from '#lib/server/sse.ts';

export const GET: RequestHandler = ({ locals, request }) => {
	requireAdmin(locals);
	return stateStream(getCurrentState, subscribeToCrawl, request.signal);
};
