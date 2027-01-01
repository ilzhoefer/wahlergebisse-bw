import { dev } from '$app/env';
import { error } from '@sveltejs/kit';
import { r } from '#lib/server/graphql/index.ts';

/**
 * Dev-only trigger for regenerating the typed GraphQL client at src/lib/generated-client/. Hit
 * this route (GET /dev/generate-graphql-client) with the dev server running, whenever
 * src/lib/server/graphql/index.ts's query/mutation fields change — mirrors db:generate's role for
 * schema.ts changes. Disabled outside development (rumble's clientCreator writes to the filesystem,
 * which must never happen from a request handler in production).
 */
export const GET = async () => {
	if (!dev) error(403, 'Only available in development');

	await r.clientCreator({
		// Relative, not an absolute dev-server URL — this client is only ever used from browser-side
		// Svelte code (never during SSR), where a relative URL resolves against the current origin
		// regardless of host/port, in both dev and production.
		apiUrl: '/graphql',
		outputPath: './src/lib/generated-client'
	});

	return Response.json({ ok: true });
};
