import maplibre from 'maplibre-gl/package.json' with { type: 'json' };
import {
	BOEBLINGEN,
	BUNDESTAG,
	GEMEINDEN,
	GEMEINDERAT,
	LANDTAG,
	OPEN_DATA_GEMEINDE,
	STUTTGART,
	electionOf,
	elected,
	inWahlkreis,
	onlyBallots,
	totals
} from './support/data.ts';
import { expect, openMap, partyRow, pct, statusLine, test } from './support/test.ts';

const btw25 = electionOf(BUNDESTAG, '2025-02-23');
const btw21 = electionOf(BUNDESTAG, '2021-09-26');
const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
const BTW = 'wahl=2&datum=2025-02-23';
const GR = 'wahl=6&datum=2024-06-09';
const KREIS_BB = [GEMEINDEN[1], GEMEINDEN[2], GEMEINDEN[3]];
const heading = 'h1, h2, .name';

test('the start page shows an election', async ({ page }) => {
	await openMap(page, '');
	await expect(page).toHaveTitle(/Wahl/);
	await expect(partyRow(page, 'CDU')).toContainText('%');
});

// With another version's worker the map still works, but draws stray lines and garbled place names.
test("the map's worker is of the same version as the map", async ({ page }) => {
	const [worker] = await Promise.all([
		page.waitForResponse(/maplibre-gl-worker[^/]*\.mjs$/),
		page.goto('/')
	]);
	expect(/maplibre-gl-js\/blob\/v([\d.]+)\//.exec(await worker.text())?.[1]).toBe(maplibre.version);
});

test('a place shows its own result, with seats', async ({ page }) => {
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
	const result = totals(gr24, [BOEBLINGEN]);
	const seats = elected(gr24, [BOEBLINGEN]);
	for (const list of result.votes.keys()) {
		await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
		const n = seats.filter((s) => s.list === list).length;
		await expect(partyRow(page, list).locator('.seats')).toHaveText(String(n));
	}
});

test('a Kreis adds up its Gemeinden', async ({ page }) => {
	await openMap(page, `${GR}&gebiet=81150000000`);
	await expect(partyRow(page, 'CDU')).toContainText(pct(totals(gr24, KREIS_BB).share('CDU')));
});

test('Erst- and Zweitstimme are told apart', async ({ page }) => {
	await openMap(page, `${BTW}&gebiet=${BOEBLINGEN.rs}&stimme=e`);
	const [first, second] = [0, 1].map((v) => totals(btw25, [BOEBLINGEN], v).share('SPD'));
	expect(first.toFixed(1)).not.toBe(second.toFixed(1));
	await expect(partyRow(page, 'SPD')).toContainText(pct(first));
	await page.getByRole('button', { name: /^Zweit/ }).click();
	await expect(partyRow(page, 'SPD')).toContainText(pct(second));
	await expect(page).toHaveURL(/stimme=z/);
});

test('switching election and date', async ({ page }) => {
	await openMap(page, `${BTW}&stimme=z`);
	const [election, date] = [page.getByLabel('Wahl', { exact: true }), page.getByLabel('Wahldatum')];
	await date.selectOption('2021-09-26');
	await expect(statusLine(page)).toContainText('Bundestagswahl 26.09.2021');
	await expect(page).toHaveURL(/datum=2021-09-26/);
	await expect(partyRow(page, 'CDU')).toContainText(pct(totals(btw21, GEMEINDEN, 1).share('CDU')));
	await election.selectOption({ label: 'Gemeinderatswahl' });
	await expect(statusLine(page)).toContainText('Gemeinderatswahl 09.06.2024');
	await expect(page).toHaveURL(/wahl=6/);
});

test('switching the Ebene', async ({ page }) => {
	await openMap(page, BTW);
	await expect(statusLine(page)).toContainText(/^4 Regierungsbezirke/i);
	for (const [value, count] of [
		['Kreis', '44'],
		['Gemeinde', '1.?1\\d\\d'],
		['Wahlkreis', '38']
	]) {
		await page.getByLabel('Ebene').selectOption(value);
		await expect(statusLine(page)).toContainText(new RegExp(`^${count} ${value}`, 'i'));
		await expect(page).toHaveURL(new RegExp(`ebene=${value}`));
	}
});

// Each colouring mode: reachable by click, and its link opens the same view.
for (const { slug, button, more, query, shows } of [
	{ slug: null, button: 'Stärkste Partei', more: false, query: BTW, shows: /Stärkste Partei/i },
	{
		slug: 'zweite',
		button: 'Zweitstärkste Partei',
		more: true,
		query: BTW,
		shows: /Zweitstärkste Partei/i
	},
	{
		slug: 'beteiligung',
		button: 'Wahlbeteiligung',
		more: true,
		query: BTW,
		shows: /Wahlbeteiligung/i
	},
	{ slug: 'hochburg', button: 'Hochburg', more: true, query: BTW, shows: /Hochburg/i },
	{
		slug: 'splitting',
		button: 'Stimmensplitting',
		more: true,
		query: BTW,
		shows: /Erst- vs\. Zweitstimme/i
	},
	{ slug: 'veraenderung', button: 'Veränderung', more: false, query: BTW, shows: /ggü\. 2021/i },
	{ slug: 'briefwahl', button: 'Briefwahl', more: true, query: BTW, shows: /Briefwahl vs\. Urne/i },
	{ slug: 'punkte', button: 'Punkte', more: true, query: GR, shows: /1 Punkt = [\d.]+ Stimmen/i }
]) {
	test(`mode ${button}`, async ({ page }) => {
		await openMap(page, slug ? query : `${query}&modus=beteiligung`);
		if (more) await page.getByRole('button', { name: /^Modus|^Weitere/ }).click();
		await page
			.getByRole(more ? 'menuitem' : 'button', { name: new RegExp(`^\\s*${button}`) })
			.click();
		const legend = page.locator('.legend');
		await expect(legend).toContainText(shows);
		if (slug) await expect(page).toHaveURL(new RegExp(`modus=${slug}`));
		else await expect(page).not.toHaveURL(/modus=/);

		// Both can still be loading, so neither text is taken as the final one.
		const copy = await page.context().newPage();
		await copy.goto(page.url());
		await expect(async () => {
			expect(await copy.locator('.legend').innerText({ timeout: 500 })).toBe(
				await legend.innerText()
			);
		}).toPass({ timeout: 10_000 });
	});
}

test('Veränderung compares with the chosen election', async ({ page }) => {
	await openMap(page, `${BTW}&stimme=z&gebiet=${BOEBLINGEN.rs}&modus=veraenderung&partei=AfD`);
	await expect(page.getByLabel('Vergleichswahl')).toHaveValue(/2021-09-26/);
	const change =
		totals(btw25, [BOEBLINGEN], 1).share('AfD') - totals(btw21, [BOEBLINGEN], 1).share('AfD');
	expect(change).toBeGreaterThan(5);
	// Shares are rounded after subtracting, or before: both are within 0.1.
	const shown = partyRow(page, 'AfD').locator('.pct');
	await expect(shown).toContainText(/\d.* Pkt/);
	expect(Number(/-?[\d,]+/.exec(await shown.innerText())![0].replace(',', '.'))).toBeCloseTo(
		change,
		0
	);
});

test.describe('Briefwahl', () => {
	const ZWEITSTIMME = 1;
	const ltw = electionOf(LANDTAG, '2026-03-08');
	const LTW = 'wahl=3&datum=2026-03-08';
	for (const { area, query, election, places } of [
		{
			area: 'a Gemeinde',
			query: `${BTW}&gebiet=${BOEBLINGEN.rs}`,
			election: btw25,
			places: [BOEBLINGEN]
		},
		// Weil im Schönbuch, without a postal result of its own, isn't part of its Kreis here.
		{ area: 'a Kreis', query: `${BTW}&gebiet=81150000000`, election: btw25, places: KREIS_BB },
		{ area: 'the Land', query: BTW, election: btw25, places: GEMEINDEN },
		// One Wahlkreis of a city with several: only its own Wahlbezirke.
		{
			area: 'a Wahlkreis',
			query: `${LTW}&ebene=Wahlkreis&wk=1`,
			election: ltw,
			places: inWahlkreis(1, GEMEINDEN)
		}
	])
		test(`compares both for ${area}`, async ({ page }) => {
			await openMap(page, `${query}&stimme=z&modus=briefwahl&partei=CDU`);
			const [urne, brief] = (['urne', 'brief'] as const).map((kind) =>
				totals(election, onlyBallots(kind, places), ZWEITSTIMME)
			);
			for (const party of ['CDU', 'AfD']) {
				const both = partyRow(page, party).locator('.secondary');
				await expect(both).toContainText(pct(urne.share(party)));
				await expect(both).toContainText(pct(brief.share(party)));
				const diff = brief.share(party) - urne.share(party);
				await expect(partyRow(page, party).locator('.pct')).toHaveText(
					`${(diff > 0 ? '+' : '') + diff.toFixed(1).replace('.', ',')} Pkt.`
				);
			}
			const votes = (t: typeof urne) => [...t.votes.values()].reduce((a, b) => a + b, 0);
			await expect(page.locator('.explanation')).toContainText(
				pct((votes(brief) / (votes(brief) + votes(urne))) * 100)
			);
		});

	test('says where postal votes are not counted separately', async ({ page }) => {
		await openMap(page, `${BTW}&gebiet=${OPEN_DATA_GEMEINDE.rs}&modus=briefwahl`);
		await expect(page.getByText('kein eigenes Briefwahl-Ergebnis')).toBeVisible();
		await expect(page.locator('.row')).toHaveCount(0);
	});
});

test('choosing the Hochburg party', async ({ page }) => {
	await openMap(page, `${BTW}&modus=hochburg&partei=CDU`);
	await page.getByLabel('Partei', { exact: true }).selectOption('SPD');
	await expect(page.locator('.legend')).toContainText(/Hochburg SPD/i);
	await expect(page).toHaveURL(/partei=SPD/);
});

test('clicking the map goes one level down, the breadcrumb back up', async ({ page }) => {
	await openMap(page, GR);
	const canvas = page.locator('canvas.maplibregl-canvas');
	const box = (await canvas.boundingBox())!;
	// The middle of Baden-Württemberg; the areas are clickable a moment after the page is.
	await expect(async () => {
		await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
		await expect(page).toHaveURL(/gebiet=8\d0{9}/, { timeout: 500 });
	}).toPass();
	await expect(page.getByRole('button', { name: /^Regierungsbezirk / })).toBeVisible();
	// Retrying the click above may have gone down more than one level.
	const up = page.getByRole('button', { name: '↑ eine Ebene zurück' });
	await expect(async () => {
		if (await up.isVisible()) await up.click({ timeout: 500 });
		await expect(page).not.toHaveURL(/gebiet=/, { timeout: 500 });
	}).toPass();
	await expect(up).toHaveCount(0);
});

test('hovering shows the result of the area under the cursor', async ({ page }) => {
	await openMap(page, GR);
	const canvas = page.locator('canvas.maplibregl-canvas');
	const box = (await canvas.boundingBox())!;
	await expect(async () => {
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.move(box.x + box.width / 2 + 5, box.y + box.height / 2 + 5);
		await expect(page.getByText(/Klick öffnet/)).toBeVisible({ timeout: 500 });
	}).toPass();
});

test('searching for a place', async ({ page }) => {
	await openMap(page, GR);
	await page.getByRole('combobox', { name: 'Suche' }).fill('Böbling');
	await page
		.getByRole('option', { name: /^Böblingen/ })
		.first()
		.click();
	await expect(page).toHaveURL(new RegExp(`gebiet=(${BOEBLINGEN.rs}|81150000000)`));
});

test('searching for an elected person', async ({ page }) => {
	await openMap(page, GR);
	const [person] = elected(gr24, [BOEBLINGEN]);
	const box = page.getByRole('combobox', { name: 'Suche' });
	await box.fill(person.name.split(' ')[1]);
	await expect(page.getByRole('option', { name: new RegExp(person.name) }).first()).toBeVisible();
	await box.press('Enter');
	await expect(page).toHaveURL(new RegExp(`gebiet=${BOEBLINGEN.rs}`));
});

test('a list opens its candidates', async ({ page }) => {
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
	await partyRow(page, 'CDU').getByRole('button', { name: /CDU/ }).click();
	const [first] = elected(gr24, [BOEBLINGEN]);
	const link = page.getByRole('link', { name: first.name });
	await expect(link).toBeVisible();
	await link.click();
	await expect(page.getByRole('heading', { level: 1, name: first.name })).toBeVisible();
});

test('shares and vote counts', async ({ page }) => {
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
	await page
		.getByRole('group', { name: 'Werte als Anteil oder Stimmenzahl' })
		.getByRole('button', { name: 'Stimmen' })
		.click();
	const votes = totals(gr24, [BOEBLINGEN]).votes.get('CDU')!;
	await expect(partyRow(page, 'CDU')).toContainText(votes.toLocaleString('de-DE'));
	await expect(page).toHaveURL(/werte=absolut/);
});

test('a Wahlkreis names its members', async ({ page }) => {
	await openMap(page, `${BTW}&ebene=Wahlkreis&wk=260`);
	await expect(
		page
			.locator(heading)
			.filter({ hasText: /^Böblingen$/ })
			.first()
	).toBeVisible();
	await expect(page.getByText('Direktmandat', { exact: true })).toBeVisible();
	await expect(page.getByText(/Quelle: © Die Bundeswahlleiterin/)).toBeVisible();
});

test("Stuttgart's Wahlbezirke", async ({ page }) => {
	await openMap(page, `${BTW}&gebiet=${STUTTGART.rs}`);
	await expect(statusLine(page)).toContainText(/Wahlbezirke/i);
	await openMap(page, `${BTW}&stimme=z&gebiet=${STUTTGART.rs}&wb=006-11`);
	// The Urnenwahlbezirk together with its Briefwahlbezirk.
	const both = {
		...STUTTGART,
		stations: STUTTGART.stations.filter((s) => /^006-[16]1 /.test(s.name))
	};
	expect(both.stations).toHaveLength(2);
	await expect(partyRow(page, 'GRÜNE')).toContainText(pct(totals(btw25, [both], 1).share('GRÜNE')));
});

test("a Gemeinde known only from its Landkreis's open data", async ({ page }) => {
	await openMap(page, `${BTW}&gebiet=81150051051`);
	await expect(
		page.locator(heading).filter({ hasText: 'Weil im Schönbuch' }).first()
	).toBeVisible();
	await expect(partyRow(page, 'CDU')).toContainText('%');
});

test('resetting the view', async ({ page }) => {
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
	await page.getByRole('button', { name: 'Zurücksetzen' }).click();
	await expect(page).not.toHaveURL(/gebiet=/);
});

test('the embed view is the map alone, and its code can be copied', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
	await page.getByRole('button', { name: 'Einbetten' }).click();
	await expect(page.getByRole('button', { name: 'Kopiert' })).toBeVisible();
	const code = await page.evaluate(() => navigator.clipboard.readText());
	const src = /src="([^"]+)"/.exec(code)![1].replaceAll('&amp;', '&');
	expect(src).toContain('embed=1');

	await page.goto(src);
	await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
	await expect(page.getByRole('combobox', { name: 'Suche' })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Zurücksetzen' })).toHaveCount(0);
});

test('English', async ({ page }) => {
	await openMap(page, GR);
	await page.getByRole('button', { name: 'EN', exact: true }).click();
	await expect(page.getByRole('link', { name: 'About' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await page.getByRole('button', { name: 'DE', exact: true }).click();
	await expect(page.getByRole('link', { name: 'Über das Projekt' })).toBeVisible();
});

test('a low window still has room for the results', async ({ page }) => {
	// Stuttgart has the most above its results: several Wahlkreise with their members.
	await page.setViewportSize({ width: 1190, height: 620 });
	await openMap(page, `wahl=2&datum=2025-02-23&gebiet=${STUTTGART.rs}`);
	await partyRow(page, 'FDP').scrollIntoViewIfNeeded();
	for (const party of ['CDU', 'GRÜNE', 'SPD', 'AfD', 'FDP'])
		await expect(partyRow(page, party)).toBeInViewport({ ratio: 1 });
	const csv = page.getByRole('link', { name: 'CSV', exact: true });
	await csv.scrollIntoViewIfNeeded();
	await expect(csv).toBeInViewport({ ratio: 1 });

	// With enough room the end of the panel is there without scrolling.
	await page.setViewportSize({ width: 1190, height: 1400 });
	await page.reload();
	await expect(partyRow(page, 'FDP')).toBeInViewport({ ratio: 1 });
	await expect(csv).toBeInViewport({ ratio: 1 });
});

test.describe('on election night', () => {
	const query = 'wahl=6&datum=2024-06-09';
	const idle = { live: false, updatedAt: '2024-06-09T15:00:00.000Z', gemeinden: 0, total: 10 };

	test('a map opened before the count notices its start', async ({ page }) => {
		let status: object | null = idle;
		await page.route('**/api/live?*', (route) =>
			status ? route.fulfill({ json: status }) : route.fulfill({ status: 503 })
		);
		await page.clock.install();
		await openMap(page, query);
		const notice = page.getByText(/Auszählung läuft/).filter({ visible: true });
		await expect(notice).toHaveCount(0);

		// One failed request doesn't end it either.
		status = null;
		await page.clock.runFor('06:00');
		status = { ...idle, live: true, gemeinden: 3 };
		await page.clock.runFor('06:00');
		await expect(notice).toBeVisible();

		status = { ...idle, updatedAt: '2024-06-09T17:00:00.000Z', gemeinden: 10 };
		await page.clock.runFor('01:00');
		await expect(
			page.getByRole('button', { name: 'Neue Ergebnisse laden' }).filter({ visible: true })
		).toBeVisible();
	});

	test('an embedded map reloads itself when new results are in', async ({ page }) => {
		let status = idle;
		await page.route('**/api/live?*', (route) => route.fulfill({ json: status }));
		await page.clock.install();
		await page.goto(`/?${query}&embed=1`);
		await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
		status = { ...idle, updatedAt: '2024-06-09T17:00:00.000Z' };
		const reloaded = page.waitForEvent('load');
		await page.clock.runFor('06:00');
		await reloaded;
	});
});
