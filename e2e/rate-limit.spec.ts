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
