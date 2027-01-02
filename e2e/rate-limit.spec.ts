import { request as httpRequest } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { ORIGIN, PASSWORD } from './support/env.ts';
import { expect, test } from './support/test.ts';

/** Requests from a public address; everything else in these tests comes from a private one. */
const from = (ip: string) => ({ headers: { 'X-Forwarded-For': ip } });

for (const [i, path] of ['/api/kandidaten', '/en/api/kandidaten', '/api/%6bandidaten'].entries())
	test(`too many requests to ${path} are refused`, async ({ request }) => {
		const ip = `203.0.113.${i + 1}`;
		// A burst of 30 is fine, and one more per second.
		const statuses = await Promise.all(
			Array.from({ length: 60 }, async () =>
				(await request.get(`${path}?q=Mustermann`, from(ip))).status()
			)
		);
		expect(statuses.filter((s) => s === 200).length).toBeGreaterThanOrEqual(30);
		expect(statuses).toContain(429);
		// Others are not affected.
		const other = await request.get(`${path}?q=Mustermann`, from('203.0.113.99'));
		expect(other.status()).toBe(200);
	});

test('GraphQL is limited under every spelling of its path', async ({ request }) => {
	const query = { data: { query: '{ __typename }' } };
	const statuses = await Promise.all(
		Array.from({ length: 200 }, async (_, i) =>
			(
				await request.post(['/graphql', '/en/graphql', '/%67raphql'][i % 3], {
					...query,
					...from('203.0.113.50')
				})
			).status()
		)
	);
	expect(statuses).toContain(429);
});

/** A login whose password follows once `sendBody` resolves; answers with the status. */
const slowLogin = (password: string, ip: string, sendBody: Promise<unknown>) =>
	new Promise<number>((done, failed) => {
		const body = new URLSearchParams({ password }).toString();
		const req = httpRequest(
			`${ORIGIN}/admin/login`,
			{
				method: 'POST',
				headers: {
					Accept: 'text/html',
					'Content-Length': body.length,
					'Content-Type': 'application/x-www-form-urlencoded',
					Origin: ORIGIN,
					'X-Forwarded-For': ip
				}
			},
			(res) => {
				res.resume();
				done(res.statusCode!);
			}
		);
		req.on('error', failed);
		req.flushHeaders();
		void sendBody.then(() => req.end(body));
	});

test('guessing the admin password in parallel stops after ten', async () => {
	const { retry } = test.info();
	// A retry must not find the attempts of the run before.
	const attacker = `203.0.113.${100 + retry}`;
	const elsewhere = `203.0.113.${110 + retry}`;
	// All of them are at the server before the first password is, so they truly run in parallel.
	const allArrived = sleep(500);
	const statuses = await Promise.all(
		Array.from({ length: 40 }, (_, i) => slowLogin(`falsch-${i}`, attacker, allArrived))
	);
	expect(statuses.filter((s) => s === 401)).toHaveLength(10);
	expect(statuses.filter((s) => s === 429)).toHaveLength(30);
	// Not even the right password gets in from there any more, but it does from elsewhere, and logging
	// in often is no offence.
	const now = Promise.resolve();
	expect(await slowLogin(PASSWORD, attacker, now)).toBe(429);
	for (let i = 0; i < 12; i++) expect(await slowLogin(PASSWORD, elsewhere, now)).toBe(303);
});

test('changing the IPv6 address within a network gives no further guesses', async () => {
	// The network differs per retry, see above.
	const net = `2001:db8:0:${1 + test.info().retry}`;
	const now = Promise.resolve();
	const statuses = [];
	for (let i = 1; i <= 12; i++) statuses.push(await slowLogin(`falsch-${i}`, `${net}::${i}`, now));
	expect(statuses).toEqual([...Array<number>(10).fill(401), 429, 429]);
	expect(await slowLogin(PASSWORD, '2001:db8:1::1', now)).toBe(303);
});
