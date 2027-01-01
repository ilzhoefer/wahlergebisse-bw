import { r } from '#lib/server/graphql/index.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ request }) => r.handle(request);
export const POST: RequestHandler = ({ request }) => r.handle(request);
