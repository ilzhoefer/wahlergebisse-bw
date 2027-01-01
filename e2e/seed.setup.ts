import { execSync } from 'node:child_process';
import { expect, test as setup } from '@playwright/test';
import postgres from 'postgres';
import { GEMEINDEN, SEEDED } from './support/data.ts';
import { ADMIN_STATE, DATABASE_URL, KOMM_ONE_URL, PASSWORD } from './support/env.ts';

/** Reference data, then one crawl per election of support/data.ts through the admin API. */
setup('fill the database', async ({ page }) => {
	setup.setTimeout(180_000);
	execSync('bun run db:seed', { env: { ...process.env, DATABASE_URL } });
	// A crawl visits every Gemeinde in every step. Those that vote plus the rest of the Landkreis
	// Böblingen (which has nothing to show) are enough, and take a second instead of ten.
	const sql = postgres(DATABASE_URL);
	await sql`DELETE FROM cities WHERE rs NOT IN ${sql(GEMEINDEN.map((g) => g.rs))} AND rs / 10000000 <> 8115`;
	await sql.end();

	await page.goto('/admin/login');
	await page.getByLabel('Passwort').fill(PASSWORD);
	await page.getByRole('button', { name: 'Anmelden' }).click();
	await expect(page).toHaveURL('/admin');
	// Otherwise the crawls below would ask the real websites for thousands of pages.
	const admin = await (await page.request.get('/admin')).text();
	expect(admin).toContain(KOMM_ONE_URL);
	expect(admin).toContain(`${KOMM_ONE_URL}/ltw26/`);
	await page.context().storageState({ path: ADMIN_STATE });

	for (const e of SEEDED) {
		await setup.step(`crawl ${e.title} ${e.date}`, async () => {
			const started = await page.request.post('/admin/crawl', {
				data: { date: e.date, electionTypeId: e.type, parallel: 8 }
			});
			expect(await started.json()).toEqual({ started: true });
			await expect
				.poll(
					async () =>
						(await (await page.request.get(`/api/live?wahl=${e.type}&datum=${e.date}`)).json())
							.updatedAt,
					{ timeout: 60_000, intervals: [250] }
				)
				.not.toBeNull();
		});
	}
});
