import pkg from '../package.json' with { type: 'json' };
import {
	ALPHABETICAL_LIST,
	BOEBLINGEN,
	GEMEINDERAT,
	KREISTAG,
	SEATS,
	GEMEINDEN,
	candidatesOf,
	electionOf,
	elected,
	totals
} from './support/data.ts';
import { expect, pct, test } from './support/test.ts';

const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
/** Last on the CDU's ballot and first by votes, see PERSONAL_WEIGHT. */
const jumper = candidatesOf(BOEBLINGEN, 0, gr24.lists)[5];

test.describe('Gemeinde page', () => {
	test.beforeEach(({ page }) => page.goto(`/gemeinde/${BOEBLINGEN.rs}`));

	test('shows every election', async ({ page }) => {
		await expect(page.getByRole('heading', { level: 1, name: 'Böblingen' })).toBeVisible();
		for (const name of ['Gemeinderatswahl', 'Kreistagswahl', 'Bundestagswahl'])
			await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
		const council = page.locator('#wahl-6');
		await expect(council).toContainText('Ergebnis vom 09.06.2024');
		await expect(council.getByRole('listitem').filter({ hasText: /^CDU/ }).first()).toContainText(
			pct(totals(gr24, [BOEBLINGEN]).share('CDU'))
		);
	});

	test('lists the council and its Listenspringer', async ({ page }) => {
		const council = page.locator('#wahl-6');
		await expect(council).toContainText(`(${SEATS} Mitglieder)`);
		for (const { name } of elected(gr24, [BOEBLINGEN]))
			await expect(council.getByRole('link', { name }).first()).toBeVisible();
		await expect(council.locator('.jumps')).toContainText(jumper);
		await expect(council.locator('.jumps')).not.toContainText(ALPHABETICAL_LIST);
	});

	test('switches to vote counts', async ({ page }) => {
		const votes = totals(gr24, [BOEBLINGEN]).votes.get('CDU')!.toLocaleString('de-DE');
		const council = page.locator('#wahl-6');
		await expect(async () => {
			await council.getByRole('button', { name: 'Stimmen' }).click();
			await expect(council.locator('.bars')).toContainText(votes, { timeout: 500 });
		}).toPass();
	});

	test('has the trend as a chart and as a table', async ({ page }) => {
		const trend = page.locator('#entwicklung');
		await expect(trend.getByText('BT2025').first()).toBeAttached();
		await trend.getByText('Als Tabelle anzeigen').click();
		await expect(trend.getByRole('table')).toBeVisible();
	});

	test('leads to the map', async ({ page }) => {
		await page.locator('#wahl-6').getByRole('link', { name: 'Auf der Karte →' }).click();
		await expect(page).toHaveURL(new RegExp(`gebiet=${BOEBLINGEN.rs}`));
	});
});

test('a Gemeinde without results says so, an unknown one is a 404', async ({ page }) => {
	await page.goto('/gemeinde/81155004002'); // Altdorf
	await expect(page.getByText('noch keine Ergebnisse')).toBeVisible();
	expect((await page.goto('/gemeinde/99999999999'))!.status()).toBe(404);
});

test.describe('candidate page', () => {
	test.beforeEach(({ page }) => page.goto(`/kandidat/${encodeURIComponent(jumper)}`));

	test('lists both candidacies', async ({ page }) => {
		await expect(page.getByRole('heading', { level: 1, name: jumper })).toBeVisible();
		await expect(page.getByText('2 Kandidatur(en), davon 2 × gewählt')).toBeVisible();
		const row = page.getByRole('row').filter({ hasText: '09.06.2024' });
		await expect(row).toContainText('Böblingen');
		await expect(row).toContainText('CDU');
		await expect(row).toContainText('Platz 6 → 1');
	});

	test('finds another person', async ({ page }) => {
		const other = candidatesOf(BOEBLINGEN, 1, gr24.lists)[0];
		await page.getByRole('combobox').fill(other.split(' ')[1]);
		await page.getByRole('option', { name: new RegExp(other) }).click();
		await expect(page.getByRole('heading', { level: 1, name: other })).toBeVisible();
	});
});

test('Kreistag candidates are marked as elected', async ({ page }) => {
	const kt = electionOf(KREISTAG, '2024-06-09');
	const [first] = elected(kt, [GEMEINDEN[1], GEMEINDEN[2], GEMEINDEN[3]]);
	await page.goto(`/kandidat/${encodeURIComponent(first.name)}`);
	await expect(page.getByRole('row').filter({ hasText: 'Kreistagswahl' })).toContainText('gewählt');
});

test('Listenspringer', async ({ page }) => {
	await page.goto('/listenspringer');
	await expect(page.getByRole('heading', { level: 1, name: 'Listenspringer' })).toBeVisible();
	// Seats of alphabetical lists say nothing about Listenspringer and are left out.
	const seats = GEMEINDEN.flatMap((g) => elected(gr24, [g])).filter(
		(s) => s.list !== ALPHABETICAL_LIST
	);
	await expect(page.locator('.tiles')).toContainText(`von ${seats.length} Sitzen`);
	await expect(page.getByRole('link', { name: /Mustermann-/ }).first()).toBeVisible();
	await page.getByLabel('Wahl', { exact: true }).selectOption('2019-05-26');
	await expect(page).toHaveURL(/datum=2019-05-26/);
});

for (const [path, title] of [
	['/ueber', /./],
	['/impressum', /Impressum/],
	['/datenschutz', /Datenschutz/],
	['/datenformat', /Datenformat/]
] as const) {
	test(`${path} opens`, async ({ page }) => {
		expect((await page.goto(path))!.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
	});
}

test('the Impressum names the operator', async ({ page }) => {
	await page.goto('/impressum');
	await expect(page.getByText('Max Mustermann').first()).toBeVisible();
});

test('the footer shows the version', async ({ page }) => {
	await page.goto('/daten');
	await expect(page.getByRole('link', { name: `Version ${pkg.version}` })).toBeVisible();
});

test('link previews describe the shared view', async ({ request }) => {
	const html = await (
		await request.get(`/?wahl=6&datum=2024-06-09&gebiet=${BOEBLINGEN.rs}`)
	).text();
	expect(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1]).toContain('Böblingen');
});

test('sitemap.xml and robots.txt', async ({ request }) => {
	expect(await (await request.get('/sitemap.xml')).text()).toContain(
		`/gemeinde/${BOEBLINGEN.rs}</loc>`
	);
	expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /daten/export/');
});

test('/api/live tells how complete an election is', async ({ request }) => {
	const live = await (await request.get('/api/live?wahl=6&datum=2024-06-09')).json();
	expect(live).toMatchObject({
		live: false,
		gemeinden: GEMEINDEN.length,
		total: GEMEINDEN.length
	});
	expect((await request.get('/api/live?wahl=6&datum=gestern')).status()).toBe(400);
});
