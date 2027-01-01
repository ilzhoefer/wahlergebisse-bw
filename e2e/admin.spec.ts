import type { Page } from '@playwright/test';
import { EUROPA, GEMEINDEN, GEMEINDERAT, electionOf, totals } from './support/data.ts';
import { ADMIN_STATE, PASSWORD } from './support/env.ts';
import { expect, openMap, partyRow, pct, test } from './support/test.ts';

/** The map's legend once a crawl has ended; the other Gemeinden of the database have no election. */
async function expectOutcome(page: Page, done: number) {
	const count = (status: string) =>
		page.locator('.legend .row', { hasText: status }).locator('.count');
	await expect(count('Fertig')).toHaveText(String(done));
	await expect(count('Übersprungen')).not.toHaveText('0');
	await expect(count('In Bearbeitung')).toHaveText('0');
}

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
		const europa = electionOf(EUROPA, '2024-06-09');
		await page.goto('/admin');
		await page.getByLabel('Wahlart').selectOption({ label: 'Europawahl' });
		await page.getByLabel('Wahldatum').selectOption('2024-06-09');
		await page.getByRole('button', { name: 'Crawl starten' }).click();
		await expect(page.getByText(/abgeschlossen in/)).toBeVisible({ timeout: 30_000 });
		await expect(page.locator('.log')).toContainText('Crawl abgeschlossen');
		// Only councils have seats to look up.
		await expect(page.locator('.log')).toContainText('Keine Sitzdaten bei dieser Wahlart');
		await expect(page.locator('.log')).not.toContainText('gewählte Mitglieder abrufen');
		await expectOutcome(page, europa.gemeinden.length);

		await openMap(page, 'wahl=1&datum=2024-06-09');
		await expect(partyRow(page, 'CDU')).toContainText(pct(totals(europa, GEMEINDEN).share('CDU')));
	});

	for (const [type, label] of [
		[EUROPA, 'Europawahl'],
		[GEMEINDERAT, 'Gemeinderatswahl']
	] as const)
		test(`crawling a ${label} again still counts the Gemeinden with results as done`, async ({
			page
		}) => {
			test.slow(); // A whole crawl.
			await page.goto('/admin');
			await page.getByLabel('Wahlart').selectOption({ label });
			await page.getByLabel('Wahldatum').selectOption('2024-06-09');
			await page.getByRole('button', { name: /^(Erneut abrufen|Crawl starten)$/ }).click();
			await expect(page.getByRole('button', { name: 'Crawl läuft …' })).toBeVisible();
			await expect(page.getByText(/abgeschlossen in/)).toBeVisible({ timeout: 30_000 });
			await expectOutcome(page, electionOf(type, '2024-06-09').gemeinden.length);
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
		await page.getByRole('button', { name: 'Speichern' }).click();
		await expect(page.getByText('Gespeichert.')).toBeVisible();

		await openMap(page, 'wahl=1&datum=2024-06-09');
		await expect(page.getByText(/Auszählung läuft/).filter({ visible: true })).toBeVisible();

		await page.goto('/admin/zeitplan');
		await page.getByRole('button', { name: 'Zeitplan beenden' }).click();
		await expect(page.getByRole('button', { name: 'Zeitplan beenden' })).toHaveCount(0);
	});
});
