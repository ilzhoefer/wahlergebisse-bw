import pkg from '../package.json' with { type: 'json' };
import type { Page } from '@playwright/test';
import {
	ALPHABETICAL_LIST,
	BOEBLINGEN,
	BUNDESTAG,
	GEMEINDERAT,
	KREISTAG,
	LEONBERG,
	OPEN_DATA_GEMEINDE,
	SEATS,
	SUFFIXED,
	GEMEINDEN,
	ELECTIONS,
	candidatesOf,
	electionOf,
	elected,
	stationResult,
	totals,
	onlyBallots,
	type Election,
	type Gemeinde
} from './support/data.ts';
import { expect, openMap, partyRow, pct, scan, test } from './support/test.ts';

const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
/** The votes of each candidate of a list in one Gemeinde. */
function personalVotes(e: Election, gemeinde: Gemeinde, list: number) {
	const votes = new Map<string, number>();
	for (const s of gemeinde.stations)
		for (const c of stationResult(e, gemeinde, s, 0).lists[list].candidates)
			votes.set(c.name, (votes.get(c.name) ?? 0) + c.votes);
	return votes;
}
/** Last on the CDU's ballot and first by votes, see PERSONAL_WEIGHT. */
const ballot = candidatesOf(BOEBLINGEN, 0, gr24.lists);
const jumper = ballot[5];
/** Someone's place on the CDU's list by personal votes. */
function rankOf(name: string) {
	const votes = personalVotes(gr24, BOEBLINGEN, 0);
	return 1 + [...votes.values()].filter((v) => v > votes.get(name)!).length;
}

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

test('the Gemeinde page compares Urne and Briefwahl', async ({ page }) => {
	const btw = electionOf(BUNDESTAG, '2025-02-23');
	const [urne, brief] = (['urne', 'brief'] as const).map((kind) =>
		totals(btw, onlyBallots(kind, [BOEBLINGEN]), 1)
	);
	const table = page.locator('#wahl-2').getByRole('table');
	await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
	for (const { name } of btw.lists) {
		const row = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
		await expect(row.getByRole('cell').nth(0)).toHaveText(pct(urne.share(name)));
		await expect(row.getByRole('cell').nth(1)).toHaveText(pct(brief.share(name)));
	}
	// Its postal votes aren't counted separately.
	await page.goto(`/gemeinde/${OPEN_DATA_GEMEINDE.rs}`);
	await expect(page.locator('#wahl-2')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Urne und Briefwahl' })).toHaveCount(0);
});

test.describe('Wahlbezirke on the Gemeinde page', () => {
	const btw = electionOf(BUNDESTAG, '2025-02-23');
	const ZWEITSTIMME = 1;
	const results = BOEBLINGEN.stations.map((station) => {
		const r = stationResult(btw, BOEBLINGEN, station, ZWEITSTIMME);
		const votes = (party: string) => r.lists.find((l) => l.list.name === party)!.votes;
		return { ...r, station, votesOf: votes, share: (p: string) => (votes(p) / r.votes) * 100 };
	});
	const inPerson = results.filter((r) => !r.station.postal);
	const section = (page: Page) => page.locator('#wahl-2 .wahlbezirke');

	/** Opens the table; the first click may come before the page reacts to it. */
	async function openTable(page: Page) {
		const table = section(page).getByRole('table', { name: 'Bundestagswahl nach Wahlbezirken' });
		await expect(async () => {
			await section(page)
				.getByRole('button', { name: `Alle ${results.length} Wahlbezirke anzeigen (davon 1 Brief` })
				.click({ timeout: 500 });
			await expect(table).toBeVisible({ timeout: 2000 });
		}).toPass();
		return table;
	}

	test('name where each party was strongest and weakest', async ({ page }) => {
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		for (const { name } of btw.lists) {
			const sorted = [...inPerson].sort((a, b) => b.share(name) - a.share(name));
			const party = section(page)
				.locator('.spread')
				.getByRole('listitem')
				.filter({ has: page.getByText(name, { exact: true }) });
			for (const [end, r] of [
				['.strongest', sorted[0]],
				['.weakest', sorted.at(-1)!]
			] as const) {
				await expect(party.locator(end)).toContainText(pct(r.share(name)));
				await expect(party.locator(end)).toContainText(r.station.name);
			}
			// A tick for each of them.
			const ticks = (await party.locator('path').getAttribute('d'))!.match(/M/g);
			expect(ticks).toHaveLength(inPerson.length);
		}
	});

	test('are all in a table, sorted as you like', async ({ page }) => {
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const table = await openTable(page);
		for (const r of results) {
			const row = table.getByRole('row').filter({ hasText: r.station.name });
			const cells = row.getByRole('cell');
			// Who votes by post is on no district's electoral roll.
			await expect(cells.nth(0)).toHaveText(
				r.station.postal ? '–' : pct((r.voters / r.eligible!) * 100)
			);
			await expect(cells.nth(1)).toHaveText(r.votes.toLocaleString('de-DE'));
			for (const { name } of btw.lists)
				await expect(cells.filter({ hasText: pct(r.share(name)) })).not.toHaveCount(0);
		}

		// Postal districts stay below the others, whatever the order.
		const names = () => table.locator('tr:not(.group) > th[scope="row"]').allInnerTexts();
		const byShare = [...inPerson].sort((a, b) => b.share('AfD') - a.share('AfD'));
		const order = (rows: typeof results) =>
			[...rows, ...results.filter((r) => r.station.postal)].map((r) => r.station.name);
		const shown = async () => (await names()).map((n) => n.split('\n')[0]);
		await table.getByRole('button', { name: 'AfD' }).click();
		await expect(table.getByRole('columnheader', { name: 'AfD' })).toHaveAttribute(
			'aria-sort',
			'descending'
		);
		expect(await shown()).toEqual(order(byShare));
		await table.getByRole('button', { name: 'AfD' }).click();
		expect(await shown()).toEqual(order(byShare.reverse()));

		await page.locator('#wahl-2 .bars-head').getByRole('button', { name: 'Stimmen' }).click();
		await expect(
			table.getByRole('row').filter({ hasText: results[0].station.name }).getByRole('cell')
		).toContainText([results[0].votesOf('CDU').toLocaleString('de-DE')]);
	});

	test('are named when pointing at their tick, on every line', async ({ page }) => {
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const line = (party: string) =>
			section(page)
				.locator('.spread')
				.getByRole('listitem')
				.filter({ has: page.getByText(party, { exact: true }) })
				.locator('.line');
		const best = [...inPerson].sort((a, b) => b.share('CDU') - a.share('CDU'))[0];
		const scaleEnd = Number(
			(await line('CDU').locator('svg').getAttribute('viewBox'))!.split(' ')[2]
		);
		await expect(async () => {
			await page.mouse.move(0, 0);
			const { width, height } = (await line('CDU').boundingBox())!;
			await line('CDU').hover({
				position: { x: (best.share('CDU') / scaleEnd) * width, y: height / 2 }
			});
			await expect(line('CDU').locator('.tip')).toContainText(best.station.name, { timeout: 500 });
		}).toPass();
		for (const { name } of btw.lists)
			await expect(line(name).locator('.tip')).toContainText(pct(best.share(name)));

		await page.mouse.move(0, 0);
		await expect(section(page).locator('.tip')).toHaveCount(0);
	});

	test('go by their short names', async ({ page }) => {
		// The Landtagswahl 2026 has the Gemeinde's ags in front of each.
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const stations = page.locator('#wahl-3 .spread .station');
		await expect(stations).not.toHaveCount(0);
		const names = inPerson.map((r) => r.station.name);
		for (const shown of await stations.allInnerTexts()) expect(names).toContain(shown);
	});

	test('are left out where there is nothing to compare', async ({ page }) => {
		// Two in-person districts: a table, but no strongest and weakest.
		await page.goto(`/gemeinde/${LEONBERG.rs}`);
		await expect(
			section(page).getByRole('button', {
				name: new RegExp(`^Alle ${LEONBERG.stations.length} Wahlbezirke`)
			})
		).toBeVisible();
		await expect(section(page).locator('.spread')).toHaveCount(0);
		// Its Landkreis only published the result of the whole Gemeinde.
		await page.goto(`/gemeinde/${OPEN_DATA_GEMEINDE.rs}`);
		await expect(page.locator('#wahl-2')).toBeVisible();
		await expect(section(page)).toHaveCount(0);
		for (const path of [`${OPEN_DATA_GEMEINDE.rs}/2`, `${LEONBERG.rs}/9`, 'x/2'])
			expect((await page.request.get(`/api/wahlbezirke/${path}`)).status()).toBe(404);
	});

	test('can be loaded again after an error', async ({ page }) => {
		await page.route('**/api/wahlbezirke/**', (route) => route.fulfill({ status: 500 }), {
			times: 1
		});
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const toggle = section(page).locator('.toggle');
		await expect(async () => {
			await toggle.click();
			await expect(section(page).getByRole('alert')).toBeVisible({ timeout: 500 });
		}).toPass();
		await toggle.click();
		await openTable(page);
	});

	test('are accessible', async ({ page }) => {
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		await openTable(page);
		await scan(page);
	});
});

test('a Gemeinde without results says so, an unknown one is a 404', async ({ page }) => {
	await page.goto('/gemeinde/81155004002'); // Altdorf
	await expect(page.getByText('noch keine Ergebnisse')).toBeVisible();
	expect((await page.goto('/gemeinde/99999999999'))!.status()).toBe(404);
});

test("a 404 is in the visitor's language", async ({ page, baseURL }) => {
	for (const [locale, gemeinde, candidate] of [
		['de', 'Gemeinde nicht gefunden', 'Keine Kandidatur unter diesem Namen gefunden'],
		['en', 'Municipality not found', 'No candidacy found under this name']
	]) {
		// What the language switch sets.
		await page.context().addCookies([{ name: 'PARAGLIDE_LOCALE', value: locale, url: baseURL! }]);
		for (const [path, text] of [
			['/gemeinde/99999999999', gemeinde],
			['/gemeinde/x', gemeinde],
			['/kandidat/niemand', candidate]
		]) {
			expect((await page.goto(path))!.status()).toBe(404);
			await expect(page.getByText(text)).toBeVisible();
		}
	}
});

test.describe('west of Greenwich', () => {
	test.use({ timezoneId: 'America/New_York' });

	test('an election keeps its date', async ({ page }) => {
		await page.goto('/listenspringer');
		const dates = page.getByLabel('Wahl', { exact: true });
		// The address only changes once the browser has taken over the page from the server.
		await expect(async () => {
			await dates.selectOption('2019-05-26');
			await expect(page).toHaveURL(/datum=2019-05-26/, { timeout: 500 });
		}).toPass();
		await expect(dates.locator('option:checked')).toHaveText('26.05.2019');
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const council = page.locator('#wahl-6');
		await expect(async () => {
			await council.getByRole('button', { name: 'Stimmen' }).click();
			await expect(council.getByRole('button', { name: 'Stimmen' })).toHaveAttribute(
				'aria-pressed',
				'true',
				{ timeout: 500 }
			);
		}).toPass();
		await expect(council).toContainText('Ergebnis vom 09.06.2024');
	});
});

test.describe('candidate page', () => {
	test.beforeEach(({ page }) => page.goto(`/kandidat/${encodeURIComponent(jumper)}`));

	test('lists both candidacies', async ({ page }) => {
		await expect(page.getByRole('heading', { level: 1, name: jumper })).toBeVisible();
		// Gemeinderatswahl 2019 and 2024, in the same place on the same list.
		const councils = ELECTIONS.filter((e) => e.type === GEMEINDERAT);
		const won = councils.filter((e) => elected(e, [BOEBLINGEN]).some((m) => m.name === jumper));
		await expect(
			page.getByText(`${councils.length} Kandidatur(en), davon ${won.length} × gewählt`)
		).toBeVisible();
		const row = page.getByRole('row').filter({ hasText: '09.06.2024' });
		await expect(row).toContainText('Böblingen');
		await expect(row).toContainText('CDU');
		await expect(row).toContainText(`Platz ${ballot.indexOf(jumper) + 1} → ${rankOf(jumper)}`);
	});

	test('finds another person', async ({ page }) => {
		const other = candidatesOf(BOEBLINGEN, 1, gr24.lists)[0];
		await page.getByRole('combobox').fill(other.split(' ')[1]);
		await page.getByRole('option', { name: new RegExp(other) }).click();
		await expect(page.getByRole('heading', { level: 1, name: other })).toBeVisible();
	});
});

test('father and son have a page each', async ({ page }) => {
	const { place, list, names } = SUFFIXED;
	const [father, son, known] = names;
	const row = page.getByRole('row').filter({ hasText: '09.06.2024' });
	const votes = personalVotes(gr24, place, list);
	for (const name of [father, son]) {
		await page.goto(`/kandidat/${encodeURIComponent(name)}`);
		await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
		await expect(row).toHaveCount(1);
		await expect(row).toContainText(votes.get(name)!.toLocaleString('de-DE'));
	}
	// Links without the suffix still find whoever is the only one it can mean.
	await page.goto(`/kandidat/${encodeURIComponent(known.replace(' jun.', ''))}`);
	await expect(page.getByRole('heading', { level: 1, name: known })).toBeVisible();
	await page.goto(`/kandidat/${encodeURIComponent(father.replace(' sen.', ''))}`);
	await expect(page.getByText('Keine Kandidatur unter diesem Namen gefunden')).toBeVisible();
});

test('a Landkreis shows the seats of its Kreistag', async ({ page }) => {
	const kt = electionOf(KREISTAG, '2024-06-09');
	const kreis = kt.gemeinden.filter((g) => String(g.rs).startsWith('8115'));
	const members = elected(kt, kreis);
	await openMap(page, 'wahl=5&datum=2024-06-09&gebiet=81150000000');
	await expect(page.getByText(new RegExp(`^\\s*Sitze\\s*${members.length}\\s*$`))).toBeVisible();
	for (const { name } of kt.lists) {
		const seats = members.filter((m) => m.list === name).length;
		await expect(partyRow(page, name).locator('.seats')).toHaveText(seats ? [String(seats)] : []);
	}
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

test('the privacy policy names the host the map loads from', async ({ page, baseURL }) => {
	const hosts = new Set<string>();
	page.on('request', (r) => {
		const url = new URL(r.url());
		if (url.protocol.startsWith('http') && url.origin !== baseURL) hosts.add(url.hostname);
	});
	await page.goto('/');
	await expect.poll(() => hosts.size).toBeGreaterThan(0);
	for (const value of ['de', 'en']) {
		await page.context().addCookies([{ name: 'PARAGLIDE_LOCALE', value, url: baseURL }]);
		await page.goto('/datenschutz');
		await expect(page.locator('html')).toHaveAttribute('lang', value);
		for (const host of hosts) await expect(page.locator('body')).toContainText(host);
	}
	await expect(page.locator('a[href="https://openfreemap.org/privacy/"]')).toBeVisible();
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
	// Not 2024's: admin.spec.ts crawls that again, perhaps right now.
	const live = await (await request.get('/api/live?wahl=6&datum=2019-05-26')).json();
	expect(live).toMatchObject({
		live: false,
		gemeinden: GEMEINDEN.length,
		total: GEMEINDEN.length
	});
	expect((await request.get('/api/live?wahl=6&datum=gestern')).status()).toBe(400);
});
