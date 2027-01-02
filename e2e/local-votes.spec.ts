import {
	BOEBLINGEN,
	BUERGERENTSCHEID,
	BUERGERMEISTER,
	ELECTIONS,
	GOEPPINGEN,
	HERRENBERG,
	electionOf,
	whole
} from './support/data.ts';
import { expect, openMap, pct, test } from './support/test.ts';

const mayor = ELECTIONS.filter((e) => e.type === BUERGERMEISTER && e.date === '2022-10-16');
const first = mayor.find((e) => !e.heldOn)!;
const runoff = mayor.find((e) => e.heldOn)!;
const question = electionOf(BUERGERENTSCHEID, '2023-03-05');

const germanDate = (iso: string) => iso.split('-').reverse().join('.');
const num = (n: number) => n.toLocaleString('de-DE');
const shareOf = (e: typeof first, gemeinde: typeof HERRENBERG, name: string) => {
	const r = whole(e, gemeinde);
	return (r.votes.get(name)! / r.valid) * 100;
};
/** Whoever has the most votes. */
const leader = (e: typeof first, gemeinde: typeof HERRENBERG) =>
	[...whole(e, gemeinde).votes].sort((a, b) => b[1] - a[1])[0][0];
const winner = leader(runoff, HERRENBERG);

test('the Gemeinde page shows both rounds of a Bürgermeisterwahl', async ({ page }) => {
	await page.goto(`/gemeinde/${HERRENBERG.rs}`);
	const section = page.locator('#wahl-7');
	const rounds = section.getByRole('article');
	await expect(rounds).toHaveCount(2);
	// The runoff on its own day, and first.
	for (const [i, e] of [runoff, first].entries()) {
		const r = whole(e, HERRENBERG);
		await expect(rounds.nth(i)).toContainText(germanDate(e.heldOn ?? e.date));
		await expect(rounds.nth(i)).toContainText(pct((r.voters / r.eligible) * 100));
		for (const [name, votes] of r.votes) {
			const row = rounds.nth(i).getByRole('listitem').filter({ hasText: name });
			await expect(row).toContainText(pct(shareOf(e, HERRENBERG, name)));
			await expect(row).toContainText(num(votes));
		}
	}
	await expect(rounds.nth(0)).toContainText(`Gewählt: ${winner}`);
	await expect(rounds.nth(1)).toContainText('Niemand erhielt mehr als die Hälfte');
});

test('the Gemeinde page shows the question and the quorum of a Bürgerentscheid', async ({
	page
}) => {
	await page.goto(`/gemeinde/${GOEPPINGEN.rs}`);
	const section = page.locator('#wahl-9');
	const { eligible } = whole(question, GOEPPINGEN);
	await expect(section).toContainText(question.question!);
	await expect(section).toContainText(
		`Mehrheit für Ja, Quorum von ${num(Math.ceil(eligible * 0.2))} Stimmen erreicht`
	);
	await expect(section).toContainText(pct(shareOf(question, GOEPPINGEN, 'Ja')));
});

test('the map page keeps what is chosen in its address', async ({ page }) => {
	await page.goto('/vor-ort');
	await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
	const gemeinde = page.locator('.list').getByRole('link', { name: HERRENBERG.name });
	await expect(gemeinde).toContainText(germanDate(runoff.heldOn!));
	await expect(gemeinde).toContainText(winner);
	await expect(gemeinde).toContainText(pct(shareOf(runoff, HERRENBERG, winner)));

	await gemeinde.click();
	await expect(page).toHaveURL(new RegExp(`gebiet=${HERRENBERG.rs}`));
	await expect(page.getByRole('article')).toHaveCount(2);
	await page.getByRole('link', { name: 'Wahlbeteiligung' }).click();
	await expect(page).toHaveURL(/karte=beteiligung/);
	const r = whole(runoff, HERRENBERG);
	await expect(page.locator('.legend')).toContainText(pct((r.voters / r.eligible) * 100));
	await page.getByRole('link', { name: 'Bürgerentscheide', exact: true }).click();
	await expect(page).toHaveURL(/art=buergerentscheid/);
	await expect(page.getByText(question.question!)).toBeVisible();

	// The copied address shows the same again.
	await page.goto(page.url());
	await expect(page.getByRole('link', { name: 'Bürgerentscheide', exact: true })).toHaveAttribute(
		'aria-current',
		'true'
	);
	await expect(page.getByRole('link', { name: 'Wahlbeteiligung' })).toHaveAttribute(
		'aria-current',
		'true'
	);
});

test('the map page says what was voted on under the cursor', async ({ page }) => {
	await page.goto(`/vor-ort?gebiet=${BOEBLINGEN.rs}`);
	await expect(page.getByRole('heading', { name: 'Keine Abstimmung bekannt' })).toBeVisible();
	const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
	await expect(async () => {
		await page.mouse.move(box.x + box.width / 2 - 3, box.y + box.height / 2);
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await expect(page.locator('.maplibregl-popup')).toContainText('Keine Abstimmung bekannt', {
			timeout: 500
		});
	}).toPass();
});

test('the main map leads to them', async ({ page }) => {
	// Links from before they had their own map.
	await page.goto(`/?wahl=7&datum=2022-10-16&gebiet=${HERRENBERG.rs}`);
	await expect(page).toHaveURL(`/vor-ort?art=buergermeister&gebiet=${HERRENBERG.rs}`);

	await openMap(page, 'wahl=2&datum=2025-02-23');
	await page.getByRole('combobox', { name: 'Wahl', exact: true }).selectOption('Bürgerentscheide');
	await expect(page).toHaveURL('/vor-ort?art=buergerentscheid');
});

test('candidates are found and have a page', async ({ page }) => {
	await page.goto(`/kandidat/${encodeURIComponent(winner)}`);
	const rows = page.getByRole('row').filter({ hasText: 'Bürgermeisterwahl' });
	await expect(rows).toHaveCount(2);
	await expect(rows.nth(0)).toContainText('Stichwahl');
	await expect(rows.nth(0)).toContainText('gewählt');
	await expect(rows.nth(1)).toContainText('nicht gewählt');
	await expect(rows.nth(1)).toContainText(num(whole(first, HERRENBERG).votes.get(winner)!));
	const found = await (await page.request.get(`/api/kandidaten?q=${winner}`)).json();
	expect(found.map((p: { name: string }) => p.name)).toContain(winner);
});

test('the CSV has a line per candidate and answer', async ({ request }) => {
	const csv = async (art: string) =>
		(await (await request.get(`/daten/export/vor-ort/${art}.csv`)).text()).trim().split('\r\n');
	const mayors = await csv('buergermeister');
	expect(mayors).toHaveLength(1 + first.lists.length + runoff.lists.length);
	const r = whole(runoff, HERRENBERG);
	expect(mayors.at(-1)).toContain(
		`${r.eligible},${r.voters},${(r.voters / r.eligible) * 100},${r.invalid},${r.valid},,,`
	);
	expect(
		(await csv('buergerentscheid')).filter((l) => l.includes(question.question!))
	).toHaveLength(2);
	expect((await request.get('/daten/export/vor-ort/anderes.csv')).status()).toBe(404);
});
