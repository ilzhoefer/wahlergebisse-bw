import type { RequestHandler } from './$types';
import { requireAdmin } from '#lib/server/auth/session.ts';
import { getCurrentState, subscribeToDateDiscovery } from '#lib/server/date-discovery/index.ts';
import { stateStream } from '#lib/server/sse.ts';

export const GET: RequestHandler = ({ locals, request }) => {
	requireAdmin(locals);
	return stateStream(getCurrentState, subscribeToDateDiscovery, request.signal);
};
