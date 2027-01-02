import { fail, redirect } from '@sveltejs/kit';
import {
	checkPassword,
	createSessionToken,
	SESSION_COOKIE_NAME
} from '#lib/server/auth/session.ts';
import { createAttemptLimit } from '#lib/server/auth/attempts.ts';
import { clientNetwork } from '#lib/server/rateLimit.ts';
import type { Actions, PageServerLoad } from './$types';

// Wrong passwords per client IP (IPv6: per /64 network). Behind a reverse proxy set adapter-node's
// ADDRESS_HEADER (e.g. X-Forwarded-For), or every visitor shares the proxy's IP and one attacker locks
// out the admin too.
const attempts = createAttemptLimit(10, 15 * 60 * 1000);

export const load: PageServerLoad = ({ locals }) => {
	if (locals.isAdmin) redirect(303, '/admin');
};

export const actions: Actions = {
	default: async ({ request, cookies, getClientAddress }) => {
		const client = clientNetwork(getClientAddress());
		// Before the first await: counted afterwards, parallel guesses would all get through.
		if (!attempts.begin(client)) return fail(429, { error: 'too_many_attempts' });

		const form = await request.formData();
		const password = form.get('password')?.toString() ?? '';

		const correct = await checkPassword(password);
		if (correct === null) {
			attempts.refund(client);
			return fail(503, { error: 'busy' });
		}
		if (!correct) return fail(401, { error: 'wrong_password' });
		attempts.clear(client);

		cookies.set(SESSION_COOKIE_NAME, createSessionToken(), {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: 60 * 60 * 24
		});

		redirect(303, '/admin');
	}
};
