import { EUROPA, GEMEINDEN, electionOf, totals } from './support/data.ts';
import { ADMIN_STATE, ORIGIN, PASSWORD } from './support/env.ts';
import {
	expect,
	expectOutcome,
	openMap,
	partyRow,
	pct,
	recrawlOnAdminPage,
	test
} from './support/test.ts';

test.describe('without a session', () => {
	test('every admin page leads to the login', async ({ page, request }) => {
		for (const path of ['/admin', '/admin/qualitaet', '/admin/zeitplan']) {
			await page.goto(path);
			await expect(page).toHaveURL('/admin/login');
		}
		for (const path of ['/admin/crawl', '/admin/dates/refresh'])
			expect((await request.post(path, { data: {} })).status()).toBe(401);
	});

	test('a wrong password is refused, the right one accepted until logging out', async ({
		page
	}) => {
		await page.goto('/admin/login');
		await page.getByLabel('Passwort').fill('falsch');
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByText('Falsches Passwort')).toBeVisible();
		await page.getByLabel('Passwort').fill(PASSWORD);
		await page.getByRole('button', { name: 'Anmelden' }).click();
		await expect(page.getByRole('heading', { name: 'Neuen Crawl starten' })).toBeVisible();
		await page.getByRole('button', { name: 'Abmelden' }).click();
		await page.goto('/admin');
		await expect(page).toHaveURL('/admin/login');
	});
});

test.describe('logged in', () => {
	// One after the other: only one crawl can run at a time.
	test.describe.configure({ mode: 'serial' });
	test.use({ storageState: ADMIN_STATE });

	test('finding election dates', async ({ page }) => {
		await page.goto('/admin');
		await expect(async () => {
			await page.getByRole('button', { name: /Termine aktualisieren/ }).click({ timeout: 1000 });
			await expect(page.getByText(/\d+ Termine gefunden/)).toBeVisible({ timeout: 10_000 });
		}).toPass();
		// Found only now: the seed crawled no election on that day.
		await page.reload();
		await page.getByLabel('Wahlart').selectOption({ label: 'Bürgermeisterwahl' });
		await expect(page.getByLabel('Wahldatum')).toHaveValue('2023-10-15');
		await expect(page.getByLabel(/^Gemeinde/)).toContainText('Böblingen');
	});

	test('crawling an election puts it on the map', async ({ page }) => {
		test.slow(); // A whole crawl.
		const europa = electionOf(EUROPA, '2024-06-09');
		await page.goto('/admin');
		await page.getByLabel('Wahlart').selectOption({ label: 'Europawahl' });
		await page.getByLabel('Wahldatum').selectOption('2024-06-09');
		// "Erneut abrufen" when this test is retried after the crawl went through.
		await page.getByRole('button', { name: /^(Crawl starten|Erneut abrufen)$/ }).click();
		// Only councils have seats to look up. Waiting for this line first, as the page shows the run
		// before this one, and that it has ended, until the new one's messages arrive.
		await expect(page.locator('.log')).toContainText('Keine Sitzdaten bei dieser Wahlart', {
			timeout: 30_000
		});
		await expect(page.locator('.log')).toContainText('Crawl abgeschlossen', { timeout: 30_000 });
		await expect(page.getByText(/abgeschlossen in/)).toBeVisible();
		await expect(page.locator('.log')).not.toContainText('gewählte Mitglieder abrufen');
		await expectOutcome(page, europa.gemeinden.length);

		await openMap(page, 'wahl=1&datum=2024-06-09');
		await expect(partyRow(page, 'CDU')).toContainText(pct(totals(europa, GEMEINDEN).share('CDU')));
	});

	test('crawling it again still counts the Gemeinden with results as done', async ({ page }) => {
		await recrawlOnAdminPage(page, electionOf(EUROPA, '2024-06-09'), 'Europawahl');
	});

	test('a full reload asks first', async ({ page }) => {
		await page.goto('/admin');
		await page.getByLabel('Wahlart').selectOption({ label: 'Europawahl' });
		await page.getByRole('button', { name: /^▸ Erweitert/ }).click();
		await page.getByLabel(/Vollständiger Neulauf/).check();
		await page.getByRole('button', { name: 'Vollständig neu laden' }).click();
		const dialog = page.getByRole('alertdialog');
		await dialog.getByRole('button', { name: 'Abbrechen' }).click();
		await expect(dialog).toHaveCount(0);
		await page.getByRole('button', { name: 'Vollständig neu laden' }).click();
		await dialog.getByRole('button', { name: 'Löschen und neu laden' }).click();
		await expect(page.getByRole('button', { name: 'Crawl läuft …' })).toBeVisible();
		await expect(page.getByText(/abgeschlossen in/)).toBeVisible({ timeout: 30_000 });
	});

	test('a day that does not exist is refused', async ({ request }) => {
		const crawl = { date: '2025-02-31', electionTypeId: 1 };
		expect((await request.post('/admin/crawl', { data: crawl })).status()).toBe(400);
		const schedule = {
			electionType: '1',
			date: '2025-02-31',
			startsAt: '2025-02-28T18:00',
			endsAt: '2025-02-28T23:00',
			intervalMinutes: '15'
		};
		const saved = await request.post('/admin/zeitplan?/save', {
			form: schedule,
			headers: { Origin: ORIGIN }
		});
		expect(saved.status()).toBe(400);
	});

	test('data quality finds nothing wrong', async ({ page }) => {
		await page.goto('/admin/qualitaet?wahl=6&datum=2024-06-09');
		const n = GEMEINDEN.length;
		await expect(page.getByText(`${n} von ${n} Gemeinden mit Ergebnissen`)).toBeVisible();
		const sections = page.locator('section.card:not(.summary)');
		await expect(sections).not.toHaveCount(0);
		await expect(page.getByText('Keine Auffälligkeiten')).toHaveCount(await sections.count());
	});

	test('the election-night schedule announces itself on the map', async ({ page }) => {
		await page.goto('/admin/zeitplan');
		const today = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Berlin' });
		await page.getByLabel('Wahlart').selectOption({ label: 'Europawahl' });
		await page.getByLabel('Wahltag').fill('2024-06-09');
		await page.getByLabel('Von').fill(`${today}T00:00`);
		await page.getByLabel('Bis').fill(`${today}T00:00`);
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText(/Bitte alle Felder prüfen/)).toBeVisible();

		await page.getByLabel('Von').fill(`${today}T00:00`);
		await page.getByLabel('Bis').fill(`${today}T23:59`);
		await page.getByLabel('Wahlart').selectOption({ label: 'Europawahl' });
		await page.getByLabel('Wahltag').fill('2024-06-09');
		await page.getByLabel('Minuten zwischen den Läufen').fill('1440');
		await page.getByRole('checkbox').check(); // Off if this test ran before.
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText('Gespeichert.')).toBeVisible();
		// The form still shows what was saved, so changing one field and saving again keeps the rest.
		await expect(page.getByLabel('Wahlart').locator('option:checked')).toHaveText('Europawahl');
		await expect(page.getByLabel('Wahltag')).toHaveValue('2024-06-09');
		await expect(page.getByLabel('Von')).toHaveValue(`${today}T00:00`);
		await expect(page.getByLabel('Bis')).toHaveValue(`${today}T23:59`);
		await expect(page.getByRole('checkbox')).toBeChecked();
		await page.getByLabel('Minuten zwischen den Läufen').fill('1439');
		// "Gespeichert." still stands there from the first time.
		const saved = page.waitForResponse((r) => r.url().includes('/save'));
		await page.getByRole('button', { name: 'Speichern' }).click();
		await saved;
		await page.reload();
		await expect(page.getByLabel('Minuten zwischen den Läufen')).toHaveValue('1439');
		await expect(page.getByLabel('Wahltag')).toHaveValue('2024-06-09');

		await openMap(page, 'wahl=1&datum=2024-06-09');
		await expect(page.getByText(/Auszählung läuft/).filter({ visible: true })).toBeVisible();

		await page.goto('/admin/zeitplan');
		await page.getByRole('button', { name: 'Zeitplan beenden' }).click();
		await expect(page.getByRole('button', { name: 'Zeitplan beenden' })).toHaveCount(0);
	});
});
