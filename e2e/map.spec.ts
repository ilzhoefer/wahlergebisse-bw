import { readFileSync } from 'node:fs';
import maplibre from 'maplibre-gl/package.json' with { type: 'json' };
import {
	BOEBLINGEN,
	BUNDESTAG,
	GEMEINDEN,
	GEMEINDERAT,
	GOEPPINGEN,
	KARLSRUHE,
	LANDTAG,
	OPEN_DATA_GEMEINDE,
	STUTTGART,
	electionOf,
	elected,
	inWahlkreis,
	onlyBallots,
	totals,
	type Gemeinde
} from './support/data.ts';
import type { Page } from '@playwright/test';
import {
	areaAt,
	expect,
	onQuery,
	openMap,
	partyRow,
	pct,
	statusLine,
	test
} from './support/test.ts';
import { diffColorScale, partyColorScale, turnoutColorScale } from '../src/lib/map/colors.ts';

const btw25 = electionOf(BUNDESTAG, '2025-02-23');
const btw21 = electionOf(BUNDESTAG, '2021-09-26');
const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
const ltw26 = electionOf(LANDTAG, '2026-03-08');
const ltw21 = electionOf(LANDTAG, '2021-03-14');
const BTW = 'wahl=2&datum=2025-02-23';
const GR = 'wahl=6&datum=2024-06-09';
const LTW = 'wahl=3&datum=2026-03-08';
const KREIS_BB = [GEMEINDEN[1], GEMEINDEN[2], GEMEINDEN[3]];
const heading = 'h1, h2, .name';
const electionSelect = (page: Page) => page.getByLabel('Wahl', { exact: true });
/** The change a party's row shows, once it is there: "+5,1 Pkt." → 5.1 */
async function shownChange(page: Page, party: string) {
	const change = partyRow(page, party).locator('.pct');
	await expect(change).toContainText(/\d.* Pkt/);
	return Number(/-?[\d,]+/.exec(await change.innerText())![0].replace(',', '.'));
}
/** The Landtagswahl 2026's Wahlbezirke in the boundary files. */
const wahlbezirke26 = (
	JSON.parse(readFileSync('src/lib/geo/wahlbezirke-2026-03-08.json', 'utf8')) as {
		features: { properties: { gemeinde: number | string; name: string } }[];
	}
).features.map((f) => f.properties);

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
	expect(await shownChange(page, 'AfD')).toBeCloseTo(change, 0);
});

test.describe('Briefwahl', () => {
	const ZWEITSTIMME = 1;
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
			election: ltw26,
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

test.describe('after a change, nothing of the view before stays', () => {
	/** Holds back the first answer that `matches` until `release`, which waits for its arrival. */
	async function holdBack(
		page: Page,
		name: string,
		matches: (variables: Record<string, unknown>) => boolean
	) {
		let open = () => {};
		const gate = new Promise<void>((resolve) => (open = resolve));
		const late: Promise<unknown>[] = [];
		await onQuery(page, name, async (route, variables) => {
			if (!matches(variables)) return route.fallback();
			const answer = route.fetch();
			const done = gate.then(async () => route.fulfill({ response: await answer }));
			late.push(done);
			return done;
		});
		return {
			held: () => late.length,
			release: async () => {
				open();
				await Promise.all(late);
				// The page has to have worked it in before anything can be said to be unaffected.
				await page.waitForTimeout(500);
			}
		};
	}

	test('a late answer for the Erststimmen', async ({ page }) => {
		const first = await holdBack(page, 'RegionBreakdowns', (v) => v.voteType === '0');
		await openMap(page, `${BTW}&stimme=e`);
		await expect.poll(first.held).toBeGreaterThan(0);
		await page.getByRole('button', { name: /^Zweit/ }).click();
		const [erst, zweit] = [0, 1].map((v) => totals(btw25, GEMEINDEN, v).share('SPD'));
		expect(erst.toFixed(1)).not.toBe(zweit.toFixed(1));
		const spd = partyRow(page, 'SPD');
		await expect(spd).toContainText('%');
		const shown = await spd.innerText();
		await first.release();
		expect(await spd.innerText()).toBe(shown);
	});

	test('a late answer with the parties', async ({ page }) => {
		const first = await holdBack(page, 'Parties', (v) => v.electionType === BUNDESTAG);
		await openMap(page, `${BTW}&modus=hochburg&partei=CDU`);
		await expect.poll(first.held).toBeGreaterThan(0);
		await electionSelect(page).selectOption({ label: 'Gemeinderatswahl' });
		const parties = page.getByLabel('Partei', { exact: true }).locator('option');
		await expect(parties.filter({ hasText: 'Wählervereinigungen' })).toHaveCount(1);
		await first.release();
		await expect(parties.filter({ hasText: 'AfD' })).toHaveCount(0);
		await expect(parties.filter({ hasText: 'Wählervereinigungen' })).toHaveCount(1);
	});

	test('the Wahlbezirke of another election', async ({ page }) => {
		const names = new Set(wahlbezirke26.map((p) => p.name));
		await openMap(page, `${BTW}&stimme=z&gebiet=${STUTTGART.rs}`);
		await expect.poll(() => areaAt(page, 0.5, 0.5)).toMatch(/\d{3}-\d\d$/);
		expect(names).not.toContain(await areaAt(page, 0.5, 0.5));
		await electionSelect(page).selectOption({ label: 'Landtagswahl' });
		await expect(statusLine(page)).toContainText('08.03.2026');
		await expect.poll(async () => names.has((await areaAt(page, 0.5, 0.5)) ?? '')).toBe(true);
	});

	test('a city opens into the Wahlbezirke it has now', async ({ page }) => {
		const KONSTANZ = 83355004043;
		const count = wahlbezirke26.filter((p) => Number(p.gemeinde) === KONSTANZ).length;
		expect(count).toBeGreaterThan(0);
		await openMap(page, `${BTW}&gebiet=${KONSTANZ}`);
		await expect(statusLine(page)).toContainText('Tiefste Ebene');
		await electionSelect(page).selectOption({ label: 'Landtagswahl' });
		await expect(statusLine(page)).toContainText(new RegExp(`^${count} Wahlbezirke`, 'i'));
	});

	test('the colours, if the new ones fail to load', async ({ page }) => {
		await openMap(page, `${BTW}&modus=hochburg&partei=CDU`);
		const gradient = page.locator('.legend .gradient');
		await expect(gradient).toBeVisible();
		await onQuery(page, 'RegionData', (route) => route.fulfill({ status: 500 }));
		await page.getByLabel('Partei', { exact: true }).selectOption('SPD');
		await expect(gradient).toHaveCount(0);
	});
});

test('a page opened while the map still loads stays open', async ({ page }) => {
	let arrive = () => {};
	const boundaries = new Promise<void>((resolve) => (arrive = resolve));
	let answer = () => {};
	const data = new Promise<void>((resolve) => (answer = resolve));
	await page.route(/gemeinde[^/]*\.json/, async (route) => {
		await boundaries;
		await route.continue();
	});
	await page.route(/\/daten\/__data\.json/, async (route) => {
		await data;
		await route.continue();
	});
	await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}&werte=anteil`);
	const asked = page.waitForRequest(/\/daten\/__data\.json/);
	await page.getByRole('link', { name: 'CSV', exact: true }).click();
	await asked;
	// Now the region of the link can be shown, which changes the address.
	arrive();
	await expect(page.locator('.panel h2')).toHaveText(/^Böblingen/);
	await page.waitForTimeout(300);
	answer();
	await expect(page).toHaveURL(/\/daten$/);
});

test('a region coarser than the Ebene shows its result', async ({ page }) => {
	await openMap(page, `${GR}&ebene=Gemeinde&gebiet=81150000000`);
	await expect(partyRow(page, 'CDU')).toContainText(pct(totals(gr24, KREIS_BB).share('CDU')));
	// Briefwahl asks for both kinds of votes separately.
	await openMap(page, `${GR}&ebene=Gemeinde&gebiet=81150000000&modus=briefwahl&partei=CDU`);
	for (const kind of ['urne', 'brief'] as const)
		await expect(partyRow(page, 'CDU').locator('.secondary')).toContainText(
			pct(totals(gr24, onlyBallots(kind, KREIS_BB)).share('CDU'))
		);
});

test.describe('a party is the same under another name', () => {
	test('a local list counts for its family', async ({ page }) => {
		await openMap(page, `${GR}&modus=hochburg&partei=Wählervereinigungen&gebiet=${BOEBLINGEN.rs}`);
		await expect.poll(() => areaAt(page, 0.5, 0.5)).toMatch(/^Böblingen/);
		await expect(page.locator('.hover-card .metric-value')).toHaveText(
			pct(totals(gr24, [BOEBLINGEN]).share('Musterliste'))
		);
	});

	test('a joint list compares with its partner', async ({ page }) => {
		// Nobody in the seeded data has a joint list: give the CDU's of 2019 a partner.
		await onQuery(page, 'RegionBreakdowns', async (route, { date }) => {
			if (date !== '2019-05-26') return route.fallback();
			const body = await (await route.fetch()).text();
			return route.fulfill({
				contentType: 'application/json',
				body: body.replaceAll('"partyName":"CDU"', '"partyName":"CDU/Musterpartei"')
			});
		});
		await openMap(page, `${GR}&modus=veraenderung&partei=CDU&gebiet=${BOEBLINGEN.rs}`);
		const [was, now] = [electionOf(GEMEINDERAT, '2019-05-26'), gr24].map((e) =>
			totals(e, [BOEBLINGEN]).share('CDU')
		);
		await expect(partyRow(page, 'CDU')).toContainText(pct(was));
		expect(await shownChange(page, 'CDU')).toBeCloseTo(now - was, 0);
		await expect.poll(() => areaAt(page, 0.5, 0.5)).toMatch(/^Böblingen/);
		await expect(page.locator('.hover-card .metric-value')).toHaveText(/Pkt/);
	});
});

test('Zweitstimmen compare with the one vote of an election without them', async ({ page }) => {
	await openMap(page, `${LTW}&stimme=z&modus=veraenderung&partei=CDU&gebiet=${BOEBLINGEN.rs}`);
	const was = totals(ltw21, [BOEBLINGEN]).share('CDU');
	const now = totals(ltw26, [BOEBLINGEN], 1).share('CDU');
	await expect(partyRow(page, 'CDU')).toContainText(pct(was));
	expect(await shownChange(page, 'CDU')).toBeCloseTo(now - was, 0);
	await expect(page.getByText(/2021 gab es nur eine Stimme.*Zweitstimmen/)).toBeVisible();
	// The colours come from a query of their own.
	await expect(page.locator('.legend')).toContainText(/Pkt/);
});

test("a small party's candidate isn't called an independent", async ({ page }) => {
	await openMap(page, `${LTW}&stimme=e&gebiet=${BOEBLINGEN.rs}`);
	// The Musterliste has no party family of its own.
	await expect(partyRow(page, 'Sonstige')).toContainText('Mustermann-W5K6');
	await expect(page.getByText('Einzelbewerber')).toHaveCount(0);
});

test('the Hochburg legend has the colours of the map', async ({ page }) => {
	await openMap(page, `${BTW}&modus=hochburg&partei=SPD`);
	const scale = partyColorScale([0, 100], '#ff0000');
	const rgb = (hex: string) =>
		`rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
	await expect(page.locator('.legend .gradient')).toHaveCSS(
		'background-image',
		`linear-gradient(to right, ${rgb(scale(0)!)}, ${rgb(scale(100)!)})`
	);
});

for (const { modus, scale } of [
	{ modus: 'beteiligung', scale: turnoutColorScale([0, 1]) },
	// Runs from the largest value to the smallest.
	{ modus: 'splitting', scale: (t: number) => diffColorScale([-1, 1])(1 - 2 * t) }
])
	test(`the legend has the colours of the map all along: ${modus}`, async ({ page }) => {
		await openMap(page, `${BTW}&modus=${modus}`);
		const gradient = page.locator('.legend .gradient');
		await expect(gradient).toBeVisible();
		const stops = (await gradient.evaluate((el) => getComputedStyle(el).backgroundImage))
			.match(/rgb\([^)]*\)/g)!
			.map((c) => c.match(/\d+/g)!.map(Number));
		for (let i = 0; i <= 100; i++) {
			const at = (i / 100) * (stops.length - 1);
			const k = Math.min(Math.floor(at), stops.length - 2);
			const map = scale(i / 100)!
				.match(/\d+/g)!
				.map(Number);
			for (const c of [0, 1, 2]) {
				const shown = stops[k][c] + (stops[k + 1][c] - stops[k][c]) * (at - k);
				expect(Math.abs(shown - map[c]), `${i} %`).toBeLessThan(5);
			}
		}
	});

test("the colour scale leaves out Wahlbezirke that aren't on the map", async ({ page }) => {
	await openMap(page, `${LTW}&stimme=z&modus=hochburg&partei=GRÜNE&gebiet=${STUTTGART.rs}`);
	const share = (gemeinden: Gemeinde[]) => totals(ltw26, gemeinden, 1).share('GRÜNE');
	const wahlbezirk = (g: Gemeinde, urn: number, postal: number) =>
		share([{ ...g, stations: [g.stations[urn], g.stations[postal]] }]);
	const drawn = [
		...[0, 2, 4, 6].map((i) => wahlbezirk(STUTTGART, i, i + 1)),
		share(KREIS_BB),
		share([GOEPPINGEN]),
		share([KARLSRUHE]),
		share(GEMEINDEN.slice(6, 8)),
		share(GEMEINDEN.slice(8))
	];
	await expect(page.locator('.legend .gradient-labels')).toHaveText(
		new RegExp(`^${Math.min(...drawn).toFixed(0)} %\\s*${Math.max(...drawn).toFixed(0)} %$`)
	);
});

test('the areas are there without the base map', async ({ page }) => {
	await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
	await openMap(page, GR);
	await expect.poll(() => areaAt(page, 0.5, 0.5)).toMatch(/^Regierungsbezirk/);
});

test.describe('a link brings back', () => {
	/** Opens the page's link anew. The page writes its state into the address again with the next change,
	 * so what it didn't take from the link is gone from there. */
	async function reopen(page: Page) {
		const before = new URL(page.url()).searchParams;
		await page.goto(page.url());
		await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
		await page.waitForLoadState('networkidle');
		await page.getByRole('button', { name: 'Stimmen', exact: true }).click();
		await expect(page).toHaveURL(/werte=absolut/);
		before.set('werte', 'absolut');
		const sorted = (p: URLSearchParams) => [...p].sort();
		expect(sorted(new URL(page.url()).searchParams)).toEqual(sorted(before));
	}

	test('the place shown next to the Wahlkreise', async ({ page }) => {
		await openMap(page, `${BTW}&stimme=z&gebiet=${BOEBLINGEN.rs}`);
		await expect(page.locator('.panel h2')).toHaveText(/^Böblingen/);
		await page.getByLabel('Ebene').selectOption('Wahlkreis');
		await expect(page).toHaveURL(/ebene=Wahlkreis/);
		await expect(page).toHaveURL(new RegExp(`gebiet=${BOEBLINGEN.rs}`));
		await reopen(page);
		await expect(statusLine(page)).toContainText(/^38 Wahlkreis/i);
		await expect(page.locator('.panel h2')).toHaveText(/^Böblingen/);
		const votes = totals(btw25, [BOEBLINGEN], 1).votes.get('CDU')!;
		await expect(partyRow(page, 'CDU')).toContainText(votes.toLocaleString('de-DE'));
	});

	test('the Stimme behind Stimmensplitting', async ({ page }) => {
		await openMap(page, `${BTW}&stimme=z&modus=splitting&partei=CDU`);
		await expect(page).toHaveURL(/stimme=z/);
		await reopen(page);
		await page.getByRole('button', { name: /^\s*Stärkste Partei/ }).click();
		await expect(page.getByText('Zweitstimmen · Landeslisten')).toBeVisible();
	});

	test('every region drilled into', async ({ page }) => {
		await openMap(page, GR);
		const canvas = page.locator('canvas.maplibregl-canvas');
		await expect.poll(() => areaAt(page, 0.5, 0.5)).not.toBeNull();
		const box = (await canvas.boundingBox())!;
		await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
		await expect(page).toHaveURL(/gebiet=8\d0{9}/);
		const first = new URL(page.url()).searchParams.get('gebiet')!;
		// Another Regierungsbezirk next to it, which is still whole.
		await expect(async () => {
			for (const [x, y] of [
				[0.03, 0.5],
				[0.97, 0.5],
				[0.5, 0.03],
				[0.5, 0.97],
				[0.1, 0.1],
				[0.9, 0.9]
			])
				if ((await areaAt(page, x, y))?.startsWith('Regierungsbezirk')) {
					await canvas.click({ position: { x: box.width * x, y: box.height * y } });
					break;
				}
			await expect(page).toHaveURL(new RegExp(`offen=${first}`), { timeout: 500 });
		}).toPass();
		await reopen(page);
	});

	test('the open list and the single small ones', async ({ page }) => {
		// More lists than the panel shows at once.
		await onQuery(page, 'RegionBreakdowns', async (route) => {
			const response = await route.fetch();
			const json = await response.json();
			for (const b of json.data.regionBreakdowns)
				for (let i = 1; i <= 8; i++)
					b.rows.push({
						...b.rows[0],
						partyName: `Kleinliste ${i}`,
						votePercent: 0.1,
						seats: null
					});
			return route.fulfill({ response, json });
		});
		await openMap(page, `${GR}&gebiet=${BOEBLINGEN.rs}`);
		await partyRow(page, 'CDU').getByRole('button', { name: /CDU/ }).click();
		await page.getByRole('button', { name: /^Sonstige/ }).click();
		await expect(partyRow(page, 'Kleinliste 8')).toBeVisible();
		await expect(page).toHaveURL(/liste=CDU/);
		await expect(page).toHaveURL(/sonstige=1/);
		await reopen(page);
		await expect(partyRow(page, 'Kleinliste 8')).toBeVisible();
		const [first] = elected(gr24, [BOEBLINGEN]).filter((p) => p.list === 'CDU');
		await expect(page.getByRole('link', { name: first.name })).toBeVisible();
	});
});
