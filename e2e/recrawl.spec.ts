import postgres from 'postgres';
import type { APIRequestContext } from '@playwright/test';
import {
	ALPHABETICAL_LIST,
	BOEBLINGEN,
	BUERGERENTSCHEID,
	BUERGERMEISTER,
	BUNDESTAG,
	ELECTIONS,
	EUROPA,
	GEMEINDEN,
	GEMEINDERAT,
	GOEPPINGEN,
	HERRENBERG,
	KARLSRUHE,
	KREISTAG,
	LEONBERG,
	OPEN_DATA_GEMEINDE,
	ORTSCHAFTSRAT,
	PAGE_VOTES,
	REGIONALWAHL,
	STUTTGART,
	elected,
	electionOf,
	pagePath,
	stationResult,
	totals,
	whole,
	type Election,
	type Gemeinde
} from './support/data.ts';
import { ADMIN_STATE, DATABASE_URL, KOMM_ONE_URL } from './support/env.ts';
import {
	areaAt,
	crawl,
	expect,
	kommOneAnswer,
	kommOneAnswers,
	kommOneIsDown,
	openMap,
	partyRow,
	pct,
	recrawlOnAdminPage,
	resetKommOne,
	scan,
	statusLine,
	test
} from './support/test.ts';

/** What a second crawl of an election does to its data. Runs after all other specs, one test at a time. */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ADMIN_STATE });
test.beforeEach(() => test.setTimeout(90_000));
test.afterEach(async () => {
	await resetKommOne();
});

const api = (e: Election, ags: string) =>
	`/wahltermin-${e.date.replaceAll('-', '')}/${ags}/daten/api`;
const seatTable = (e: Election, gemeinde: Gemeinde) =>
	`${api(e, gemeinde.ags)}/wahl_${e.id}/ergebnis_ebene_gesamt_${e.id}_0.json`;
const resultOf = (e: Election, gemeinde: Gemeinde, station: number, votetype = 0) =>
	`${api(e, gemeinde.ags)}/wahl_${e.id}/ergebnis_ebene_6_id_${station}_${votetype}.json`;
const overviewOf = (e: Election, gemeinde: Gemeinde) =>
	`${api(e, gemeinde.ags)}/wahl_${e.id}/uebersicht_ebene_6_0.json`;

async function query<T extends object>(run: (sql: postgres.Sql) => Promise<unknown>): Promise<T[]> {
	const sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });
	try {
		return (await run(sql)) as T[];
	} finally {
		await sql.end();
	}
}

/** Like `crawl`, for one that is expected to fail; returns the stored error. */
async function failingCrawl(
	request: APIRequestContext,
	e: Election,
	options: { fullRun?: boolean } = {}
) {
	const started = await request.post('/admin/crawl', {
		data: { date: e.date, electionTypeId: e.type, parallel: 8, ...options }
	});
	expect(await started.json()).toEqual({ started: true });
	const last = async () =>
		(
			await query<{ status: string; error: string | null }>(
				(sql) => sql`SELECT status, error FROM crawl_run ORDER BY id DESC LIMIT 1`
			)
		)[0];
	await expect.poll(async () => (await last()).status, { timeout: 60_000 }).not.toBe('running');
	const { status, error } = await last();
	expect(status).toBe('error');
	return error;
}

test.describe("a Gemeinde from its Landkreis's open data", () => {
	const btw = electionOf(BUNDESTAG, '2025-02-23');
	const csvPath = '/wahltermin-20250223/08115000/daten/opendata/gemeinden.csv';
	const map = `wahl=2&datum=2025-02-23&stimme=z&gebiet=${OPEN_DATA_GEMEINDE.rs}`;

	test('follows the count of the Landkreis', async ({ page }) => {
		const [head, row] = (await (await fetch(KOMM_ONE_URL + csvPath)).text()).trim().split('\r\n');
		const columns = head.split(';');
		const values = row.split(';');
		const at = (column: string) => columns.indexOf(column);
		// 100 more Zweitstimmen, all for the first list on the ballot.
		const [cdu, all] = [Number(values[at('F1')]) + 100, Number(values[at('F')]) + 100];
		values[at('F1')] = String(cdu);
		values[at('F')] = String(all);
		await kommOneAnswers(csvPath, `${head}\r\n${values.join(';')}\r\n`);

		await crawl(page.request, btw);
		await openMap(page, map);
		await expect(partyRow(page, 'CDU')).toContainText(pct((cdu / all) * 100));
	});

	test('says when its postal votes are counted elsewhere', async ({ page }) => {
		const note = page.locator('#wahl-2').getByText('Die Briefwahl dieser Gemeinde wird zentral');
		await page.goto(`/gemeinde/${OPEN_DATA_GEMEINDE.rs}`);
		await expect(page.locator('#wahl-2')).toBeVisible();
		await expect(note).toHaveCount(0);

		const [head, row] = (await (await fetch(KOMM_ONE_URL + csvPath)).text()).trim().split('\r\n');
		const values = row.split(';');
		values[head.split(';').indexOf('B1')] = '0'; // voters with a polling card
		await kommOneAnswers(csvPath, `${head}\r\n${values.join(';')}\r\n`);
		await crawl(page.request, btw);
		await page.reload();
		await expect(note).toBeVisible();
	});

	test('is still there after a full reload', async ({ page }) => {
		await crawl(page.request, btw, { fullRun: true });
		await openMap(page, map);
		await expect(partyRow(page, 'CDU')).toBeVisible();
	});

	test('gives way to its own result as soon as there is one', async ({ page }) => {
		const ags = '08115051';
		const like: Gemeinde = { ...BOEBLINGEN, stations: BOEBLINGEN.stations.slice(0, 2) };
		const own = { ...like, ags };
		const ofKreis = stationResult(btw, BOEBLINGEN, BOEBLINGEN.stations[0], 1);
		const kreisShare = (ofKreis.lists[0].votes / ofKreis.votes) * 100;
		await kommOneAnswers(`/${ags}/api/termine.json`, { termine: [{ date: '23.02.2025' }] });

		// An answer nobody expects must not end the crawl of all the others.
		await kommOneAnswers(`${api(btw, ags)}/termin.json`, { hinweis: 'Wartung' });
		await crawl(page.request, btw);

		// Listed, but nothing counted yet: the Landkreis still has the only figures.
		await kommOneAnswers(
			`${api(btw, ags)}/termin.json`,
			await kommOneAnswer(`${api(btw, BOEBLINGEN.ags)}/termin.json`)
		);
		for (const fullRun of [false, true]) {
			await crawl(page.request, btw, { fullRun });
			await openMap(page, map);
			await expect(partyRow(page, 'CDU')).toContainText(pct(kreisShare));
		}

		const overview = await kommOneAnswer(overviewOf(btw, BOEBLINGEN));
		overview.tabelle.zeilen = overview.tabelle.zeilen.slice(0, 2);
		await kommOneAnswers(overviewOf(btw, own), overview);
		for (const { id } of own.stations)
			for (const v of [0, 1])
				await kommOneAnswers(
					resultOf(btw, own, id, v),
					await kommOneAnswer(resultOf(btw, BOEBLINGEN, id, v))
				);
		await crawl(page.request, btw);
		await openMap(page, map);
		const result = totals(btw, [like], 1);
		for (const list of result.votes.keys())
			await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
		// Counted once: the Gemeinde's electorate is that of its own stations.
		const eligible = like.stations.reduce(
			(sum, s) => sum + (stationResult(btw, like, s, 1).eligible ?? 0),
			0
		);
		await expect(page.getByText(eligible.toLocaleString('de-DE')).first()).toBeVisible();
	});
});

test.describe('the elected', () => {
	const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
	const kt24 = electionOf(KREISTAG, '2024-06-09');

	test('are listed once, also on a list that was not on the ballot, and go when replaced', async ({
		page
	}) => {
		const table = await kommOneAnswer(seatTable(gr24, BOEBLINGEN));
		const rows: string[][] = table.Komponente.sitze.tabelle.zeilen;
		const [leaves, stays] = [rows[0][1], rows[1][1]];
		rows[0][0] = rows[1][0] = 'Liste ohne Stimmzettel';
		await kommOneAnswers(seatTable(gr24, BOEBLINGEN), table);
		await crawl(page.request, gr24);
		await crawl(page.request, gr24);
		const council = page.locator('.council-people').first().locator('..').locator('..');
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		await expect(council.getByText(leaves, { exact: true })).toHaveCount(1);
		await expect(council.getByText(stays, { exact: true })).toHaveCount(1);

		rows[0][1] = 'Erika Mustermann-Nachgerückt';
		await kommOneAnswers(seatTable(gr24, BOEBLINGEN), table);
		await crawl(page.request, gr24);
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		await expect(council.getByText('Erika Mustermann-Nachgerückt')).toHaveCount(1);
		await expect(council.getByText(leaves, { exact: true })).toHaveCount(0);
	});

	test('stay while komm.one is down', async ({ page }) => {
		await crawl(page.request, gr24);
		await kommOneIsDown();
		await crawl(page.request, kt24);
		await crawl(page.request, gr24);
		const [member] = elected(kt24, [BOEBLINGEN, LEONBERG, HERRENBERG]);
		await page.goto(`/kandidat/${encodeURIComponent(member.name)}`);
		await expect(page.getByRole('row').filter({ hasText: 'Kreistagswahl' })).toContainText(
			'gewählt'
		);
		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		for (const { name } of elected(gr24, [BOEBLINGEN]))
			await expect(page.locator('.council-people').getByText(name).first()).toBeVisible();
	});
});

test('visitors never see half an election while it is crawled again', async ({ page }) => {
	const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
	const seats = GEMEINDEN.flatMap((g) => elected(gr24, [g])).filter(
		(s) => s.list !== ALPHABETICAL_LIST
	).length;
	let crawling = true;
	const seen = new Set<string>();
	// Read from the tables themselves: the pages keep an answer for some seconds.
	const look = query(async (sql) => {
		while (crawling) {
			const [row] = await sql`SELECT
				(SELECT count(*)::int FROM election_candidate WHERE election_type = 6
					AND date = '2024-06-09' AND elected AND NOT list_alphabetical) AS seats,
				(SELECT count(*)::int FROM election_result_aggregate_meta_region
					WHERE election_type = 6 AND date = '2024-06-09') AS regions,
				(SELECT count(*)::int FROM election_result_aggregate_party_region
					WHERE election_type = 6 AND date = '2024-06-09') AS shares,
				(SELECT count(*)::int FROM election_party_family f JOIN elections e USING (rs, election_id)
					WHERE e.election_type = 6 AND e.date = '2024-06-09') AS families`;
			seen.add(JSON.stringify(row));
		}
		return [];
	});
	for (let i = 0; i < 3; i++) await crawl(page.request, gr24);
	crawling = false;
	await look;
	expect([...seen]).toHaveLength(1);
	expect(JSON.parse([...seen][0]).seats).toBe(seats);
	await page.goto('/listenspringer');
	await expect(page.locator('.tiles')).toContainText(`von ${seats} Sitzen`);
});

test('a Bundestagswahl without a list of Wahlkreise only fills those of Stuttgart', async ({
	page
}) => {
	const btw17 = electionOf(BUNDESTAG, '2017-09-24');
	await crawl(page.request, btw17);
	const part = (inFirst: boolean): Gemeinde => ({
		...STUTTGART,
		// Of these Wahlbezirke only those of Stadtbezirk 005 vote in Stuttgart I.
		stations: STUTTGART.stations.filter((s) => s.name.startsWith('005') === inFirst)
	});
	for (const [wk, gemeinde] of [
		[258, part(true)],
		[259, part(false)]
	] as const) {
		await openMap(page, `wahl=2&datum=2017-09-24&stimme=z&ebene=Wahlkreis&wk=${wk}`);
		const result = totals(btw17, [gemeinde], 1);
		for (const list of ['CDU', 'GRÜNE'])
			await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
	}
	// Karlsruhe's votes are still there where no Wahlkreis is needed.
	await openMap(page, `wahl=2&datum=2017-09-24&stimme=z&gebiet=${KARLSRUHE.rs}`);
	await expect(partyRow(page, 'CDU')).toContainText(
		pct(totals(btw17, [KARLSRUHE], 1).share('CDU'))
	);
});

test.describe('several elections of one type on one day', () => {
	const on = (type: number) => ELECTIONS.filter((e) => e.type === type && e.date === '2022-10-16');

	test('the Ortschaften of a Gemeinde are added up', async ({ page }) => {
		const ortschaften = on(ORTSCHAFTSRAT);
		await crawl(page.request, ortschaften[0]);
		await openMap(page, `wahl=8&datum=2022-10-16&ebene=Gemeinde&gebiet=${HERRENBERG.rs}`);
		const votes = new Map<string, number>();
		let [all, eligible, voters] = [0, 0, 0];
		for (const e of ortschaften)
			for (const s of HERRENBERG.stations) {
				const r = stationResult(e, HERRENBERG, s, 0);
				all += r.votes;
				eligible += r.eligible ?? 0;
				voters += r.voters;
				for (const l of r.lists) votes.set(l.list.name, (votes.get(l.list.name) ?? 0) + l.votes);
			}
		expect([...votes.keys()].sort()).toEqual(['CDU', 'Dorfliste', 'Musterliste']);
		for (const [list, n] of votes)
			await expect(partyRow(page, list)).toContainText(pct((n / all) * 100));
		await expect(page.getByText(pct((voters / eligible) * 100)).first()).toBeVisible();
	});

	test('the Gemeinde page has the result and the council of each Ortschaft', async ({ page }) => {
		const ortschaften = on(ORTSCHAFTSRAT);
		await crawl(page.request, ortschaften[0]);
		await page.goto(`/gemeinde/${HERRENBERG.rs}`);
		const section = page.locator('#wahl-8');
		const rows = section.locator('details');
		await expect(rows).toHaveCount(ortschaften.length);
		for (const e of ortschaften) {
			const r = whole(e, HERRENBERG);
			const council = elected(e, [HERRENBERG]);
			const row = rows.filter({ hasText: e.title.replace('Ortschaftsratswahl ', '') });
			await expect(row.locator('summary')).toContainText(pct((r.voters / r.eligible) * 100));
			await expect(row.locator('summary')).toContainText(`${council.length} Sitze`);
			await row.locator('summary').click();
			for (const [list, votes] of r.votes) {
				const line = row.locator('.lists > li').filter({ hasText: list });
				await expect(line).toContainText(pct((votes / r.valid) * 100));
				await expect(line.getByRole('link')).toHaveText(
					council
						.filter((c) => c.list === list)
						.map((c) => c.name)
						.sort((a, b) => a.localeCompare(b, 'de'))
				);
			}
		}
		await scan(page);
	});

	test("a mayor's runoff is not added to the first round", async ({ page }) => {
		const first = on(BUERGERMEISTER).find((e) => !e.heldOn)!;
		const runoff = on(BUERGERMEISTER).find((e) => e.heldOn)!;
		/** The elections whose Wahlbezirke are stored. */
		const counted = async () =>
			(
				await query<{ id: number }>(
					(sql) => sql`SELECT DISTINCT r.election_id AS id FROM election_result_ps r
						JOIN elections e ON e.rs = r.rs AND e.election_id = r.election_id
						WHERE e.election_type = 7 AND e.date = '2022-10-16'`
				)
			).map((r) => r.id);
		const swapNames = () =>
			query(
				(sql) => sql`UPDATE elections e SET election_name = o.election_name FROM elections o
					WHERE e.election_type = 7 AND e.date = '2022-10-16' AND o.election_type = 7
						AND o.date = e.date AND o.rs = e.rs AND o.id <> e.id`
			);
		await crawl(page.request, first);
		// As if an earlier crawl had picked the runoff: it has two candidates, the first round three.
		await swapNames();
		await crawl(page.request, first);
		expect(await counted()).toEqual([runoff.id]);

		await swapNames();
		await crawl(page.request, first);
		expect(await counted()).toEqual([first.id]);
	});
});

test('an election named after the Ortschaft only is an Ortschaftsratswahl', async ({ page }) => {
	const weiler = electionOf(ORTSCHAFTSRAT, '2024-06-09');
	await crawl(page.request, weiler);
	await openMap(page, `wahl=8&datum=2024-06-09&ebene=Gemeinde&gebiet=${HERRENBERG.rs}`);
	const result = totals(weiler, [HERRENBERG]);
	for (const name of result.votes.keys())
		await expect(partyRow(page, name)).toContainText(pct(result.share(name)));
});

test('all days of a Bürgermeisterwahl are crawled in one go, also after one failed', async ({
	page
}) => {
	const newest = electionOf(BUERGERMEISTER, '2023-10-15');
	// Not even an entry: the crawl of that day, the first of the two, ends with an error.
	await kommOneAnswers(overviewOf(newest, BOEBLINGEN), { tabelle: { zeilen: [null] } });
	const [{ last }] = await query<{ last: number }>(
		(sql) => sql`SELECT coalesce(max(id), 0) AS last FROM crawl_run`
	);

	await page.goto('/admin');
	await page.getByLabel('Wahlart').selectOption({ label: 'Gemeinderatswahl' });
	await expect(page.getByRole('button', { name: /^Alle \d+ Termine/ })).toHaveCount(0);
	await page.getByLabel('Wahlart').selectOption({ label: 'Bürgermeisterwahl' });
	await page.getByRole('button', { name: /Termine aktualisieren/ }).click();
	await page.getByRole('button', { name: 'Alle 2 Termine abrufen' }).click({ timeout: 30_000 });
	await expect(page.getByText('Fehlgeschlagen: 15.10.2023')).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText(/abgeschlossen in/)).toBeVisible({ timeout: 30_000 });
	await expect(page.getByText('2/2', { exact: true })).toBeVisible();

	// Each day is a run of its own, and only asks the Gemeinden that voted.
	const runs = await query(
		(sql) => sql`SELECT date::text, status, city_status AS cities FROM crawl_run
			WHERE id > ${last} ORDER BY id`
	);
	expect(runs).toEqual([
		{ date: '2023-10-15', status: 'error', cities: { [BOEBLINGEN.rs]: 'skipped' } },
		{ date: '2022-10-16', status: 'done', cities: { [HERRENBERG.rs]: 'done' } }
	]);
});

test('all days in one go are refused for a statewide election and as a full reload', async ({
	request
}) => {
	for (const data of [
		{ allDates: true, electionTypeId: BUNDESTAG },
		{ allDates: true, electionTypeId: BUERGERMEISTER, fullRun: true }
	])
		expect((await request.post('/admin/crawl', { data })).status()).toBe(400);
});

test("a mayor's runoff and the question of a Bürgerentscheid are stored", async ({ page }) => {
	const question = electionOf(BUERGERENTSCHEID, '2023-03-05');
	const rounds = ELECTIONS.filter((e) => e.type === BUERGERMEISTER && e.date === '2022-10-16');
	await crawl(page.request, rounds[0]);
	await crawl(page.request, question);
	const stored = await query(
		(sql) => sql`SELECT election_id, rs::float8, date::text, runoff, question,
		eligible, voters, invalid, valid, complete, options FROM local_vote ORDER BY election_id`
	);
	const expected = [...rounds, question]
		.sort((a, b) => a.id - b.id)
		.map((e) => {
			const { votes, ...figures } = whole(e, e.gemeinden[0]);
			return {
				election_id: e.id,
				rs: e.gemeinden[0].rs,
				date: e.heldOn ?? e.date,
				runoff: !!e.heldOn,
				question: e.question ?? null,
				...figures,
				complete: true,
				options: e.lists.map((l) => ({ name: l.name, votes: votes.get(l.name), color: l.color }))
			};
		});
	expect(stored).toEqual(expected);
	// Only the Gemeinde itself: its Kreis didn't vote.
	const areas = await query<{ rs: number }>(
		(sql) => sql`SELECT DISTINCT rs::float8 FROM election_result_aggregate_meta_region
			WHERE election_type = ${BUERGERENTSCHEID}`
	);
	expect(areas).toEqual([{ rs: GOEPPINGEN.rs }]);
});

test('stations counted only later are fetched again', async ({ page }) => {
	const europa = electionOf(EUROPA, '2024-06-09');
	const [first, second, third] = BOEBLINGEN.stations;
	const overview = await kommOneAnswer(overviewOf(europa, BOEBLINGEN));
	overview.tabelle.zeilen[0].statusString = 'offen';
	overview.tabelle.zeilen[1].statusString = 'Zwischenstand';
	await kommOneAnswers(overviewOf(europa, BOEBLINGEN), overview);
	type Row = { zahl: string };
	const empty = await kommOneAnswer(resultOf(europa, BOEBLINGEN, first.id));
	for (const r of empty.Komponente.info.tabelle.zeilen.slice(1) as Row[]) r.zahl = '0';
	for (const r of empty.Komponente.tabelle.zeilen as Row[]) r.zahl = '0';
	await kommOneAnswers(resultOf(europa, BOEBLINGEN, first.id), empty);
	// So far the second has the third's result.
	await kommOneAnswers(
		resultOf(europa, BOEBLINGEN, second.id),
		await kommOneAnswer(resultOf(europa, BOEBLINGEN, third.id))
	);
	await crawl(page.request, europa, { fullRun: true });
	const map = `wahl=1&datum=2024-06-09&ebene=Gemeinde&gebiet=${BOEBLINGEN.rs}`;
	const share = async (gemeinde: Gemeinde) => {
		await openMap(page, map);
		const result = totals(europa, [gemeinde]);
		for (const list of ['CDU', 'GRÜNE', 'SPD'])
			await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
	};
	await share({
		...BOEBLINGEN,
		stations: [third, third, ...BOEBLINGEN.stations.slice(3)]
	});

	await resetKommOne();
	await crawl(page.request, europa);
	await share(BOEBLINGEN);
});

test('a candidate without a figure does not cost the others theirs', async ({ page }) => {
	const gr24 = electionOf(GEMEINDERAT, '2024-06-09');
	let name = '';
	for (const s of HERRENBERG.stations) {
		const result = await kommOneAnswer(resultOf(gr24, HERRENBERG, s.id));
		const person = result.Komponente.tabelle.zeilen[0].sub_zeilen[0];
		name = person.label.labelKurz;
		person.zahl = '---';
		await kommOneAnswers(resultOf(gr24, HERRENBERG, s.id), result);
	}
	await crawl(page.request, gr24, { fullRun: true });
	await page.goto(`/kandidat/${encodeURIComponent(name)}`);
	await expect(page.getByRole('row').filter({ hasText: '09.06.2024' })).toBeVisible();

	await resetKommOne();
	await crawl(page.request, gr24, { fullRun: true });
});

test('a full reload deletes nothing while komm.one is down', async ({ page }) => {
	const btw21 = electionOf(BUNDESTAG, '2021-09-26');
	await kommOneIsDown();
	expect(await failingCrawl(page.request, btw21, { fullRun: true })).toContain(
		'Es wurde nichts gelöscht'
	);
	await resetKommOne();
	await openMap(page, `wahl=2&datum=2021-09-26&stimme=z&gebiet=${BOEBLINGEN.rs}`);
	await expect(partyRow(page, 'CDU')).toContainText(
		pct(totals(btw21, [BOEBLINGEN], 1).share('CDU'))
	);
	const [{ n }] = await query<{ n: number }>(
		(
			sql
		) => sql`SELECT count(*)::int AS n FROM election_result JOIN elections USING (rs, election_id)
			WHERE election_type = 2 AND date = '2021-09-26'`
	);
	expect(n).toBeGreaterThan(0);
});

test('the Wahlkreis of a Gemeinde is stored once, however often it is crawled', async ({
	page
}) => {
	const btw21 = electionOf(BUNDESTAG, '2021-09-26');
	await crawl(page.request, btw21);
	const [{ n, different }] = await query<{ n: number; different: number }>(
		(sql) => sql`SELECT count(*)::int AS n, count(DISTINCT (rs, district_id))::int AS different
			FROM election_vote_district_mapping
			WHERE election_type = 2 AND date = '2021-09-26' AND ps_id IS NULL`
	);
	expect(n).toBeGreaterThan(0);
	expect(n).toBe(different);
});

test('the quality page lists Wahlbezirke without a result', async ({ page }) => {
	const btw = electionOf(BUNDESTAG, '2021-09-26');
	const gaps = page
		.locator('section.card')
		.filter({ has: page.getByRole('heading', { name: 'Gemeinden mit fehlenden Wahlbezirken' }) });
	const { ags, name, stations } = BOEBLINGEN;
	// One without any result, one without its Zweitstimmen.
	const api = `/wahltermin-20210926/${ags}/daten/api/wahl_${btw.id}`;
	for (const result of [`${stations[1].id}_0`, `${stations[1].id}_1`, `${stations[2].id}_1`])
		await kommOneAnswers(`${api}/ergebnis_ebene_6_id_${result}.json`, null);
	await crawl(page.request, btw, { fullRun: true });
	await page.goto(`/admin/qualitaet?wahl=${btw.type}&datum=${btw.date}`);
	await expect(gaps.getByRole('listitem')).toHaveCount(1);
	await expect(gaps.getByRole('listitem')).toContainText(name);
	await expect(gaps.getByRole('listitem')).toContainText(
		`2 von ${stations.length} Wahlbezirken fehlen`
	);

	// The next crawl fetches them.
	await resetKommOne();
	await crawl(page.request, btw);
	await page.reload();
	await expect(gaps).toContainText('Keine Auffälligkeiten');
});

test('Wahlbezirke whose result file is empty come from the open data', async ({ page }) => {
	const btw = electionOf(BUNDESTAG, '2025-02-23');
	const { ags, stations } = BOEBLINGEN;
	const daten = `/wahltermin-20250223/${ags}/daten`;
	// Ballot numbers have a gap: the third list doesn't stand here.
	const number = (i: number) => (i < 2 ? i + 1 : i + 2);
	const csv = stations.map((s) => {
		const [first, second] = [0, 1].map((v) => stationResult(btw, BOEBLINGEN, s, v));
		return {
			'gebiet-nr': s.name,
			'gebiet-name': s.name,
			A: first.eligible ?? '',
			B: first.voters,
			C: first.invalid,
			D: first.votes,
			E: second.invalid,
			F: second.votes,
			D3: '',
			F3: '',
			...Object.fromEntries(first.lists.map((l, i) => [`D${number(i)}`, l.votes])),
			...Object.fromEntries(second.lists.map((l, i) => [`F${number(i)}`, l.votes]))
		};
	});
	await kommOneAnswers(`${daten}/opendata/open_data.json`, {
		csvs: [{ wahl: 'Bundestagswahl', ebene: 'Wahlbezirk', url: 'wahlbezirke.csv' }]
	});
	await kommOneAnswers(
		`${daten}/opendata/wahlbezirke.csv`,
		[Object.keys(csv[0]), ...csv.map((r) => Object.values(r))].map((r) => r.join(';')).join('\r\n')
	);
	const empty = [stations[1], stations.find((s) => s.postal)!];
	for (const { id } of empty)
		for (const v of [0, 1])
			await kommOneAnswers(`${daten}/api/wahl_${btw.id}/ergebnis_ebene_6_id_${id}_${v}.json`, {
				zeitstempel: '02.07.2026 10:39'
			});
	await crawl(page.request, btw, { fullRun: true });

	for (const [v, stimme] of ['e', 'z'].entries()) {
		await openMap(page, `wahl=2&datum=2025-02-23&stimme=${stimme}&gebiet=${BOEBLINGEN.rs}`);
		const result = totals(btw, [BOEBLINGEN], v);
		for (const list of ['CDU', 'GRÜNE', 'SPD'])
			await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
		const eligible = stations.reduce(
			(sum, s) => sum + (stationResult(btw, BOEBLINGEN, s, v).eligible ?? 0),
			0
		);
		await expect(page.getByText(eligible.toLocaleString('de-DE')).first()).toBeVisible();
	}
});

test('missing Wahlbezirke are pointed out wherever they change the figures', async ({ page }) => {
	const btw = electionOf(BUNDESTAG, '2025-02-23');
	const { ags, rs, stations } = BOEBLINGEN;
	// One without any result, one without its Zweitstimmen.
	for (const result of [`${stations[1].id}_0`, `${stations[1].id}_1`, `${stations[2].id}_1`])
		await kommOneAnswers(
			`/wahltermin-20250223/${ags}/daten/api/wahl_${btw.id}/ergebnis_ebene_6_id_${result}.json`,
			null
		);
	await crawl(page.request, btw, { fullRun: true });

	const count = (gemeinden: Gemeinde[]) => gemeinden.reduce((n, g) => n + g.stations.length, 0);
	const inKreis = btw.gemeinden.filter((g) => g.ags.startsWith(ags.slice(0, 5)));
	const note = page.getByText(/^Für [\d.]+ von [\d.]+ Wahlbezirken/);
	const text = (missing: number, all: number) => `Für ${missing} von ${all} Wahlbezirken`;
	const btwMap = 'wahl=2&datum=2025-02-23';
	for (const [view, missing, all] of [
		[`stimme=z&gebiet=${rs}`, 2, stations.length],
		[`stimme=e&gebiet=${rs}`, 1, stations.length],
		[`stimme=z&gebiet=${String(rs).slice(0, 4)}0000000`, 2, count(inKreis)],
		['stimme=z', 2, count(btw.gemeinden)]
	] as const) {
		await openMap(page, `${btwMap}&${view}`);
		await expect(note).toContainText(text(missing, all));
	}
	// Böblingen's Wahlkreis.
	await openMap(page, `${btwMap}&stimme=z&ebene=Wahlkreis&wk=260`);
	await expect(note).toContainText('Für 2 von ');
	await page.goto(`/gemeinde/${rs}`);
	await expect(page.locator('#wahl-2')).toContainText(text(2, stations.length));

	// Not where nothing is missing, nor once the results are there.
	await openMap(page, `${btwMap}&stimme=z&gebiet=${KARLSRUHE.rs}`);
	await expect(partyRow(page, 'CDU')).toBeVisible();
	await expect(note).toHaveCount(0);
	await resetKommOne();
	await crawl(page.request, btw);
	await openMap(page, btwMap);
	await expect(partyRow(page, 'CDU')).toBeVisible();
	await expect(note).toHaveCount(0);
});

test('a Wahlbezirk counted in another one is not missing', async ({ page }) => {
	const btw = electionOf(BUNDESTAG, '2021-09-26');
	const { ags, stations } = BOEBLINGEN;
	const api = `/wahltermin-20210926/${ags}/daten/api/wahl_${btw.id}`;
	const overview = await kommOneAnswer(`${api}/uebersicht_ebene_6_0.json`);
	overview.tabelle.zeilen[1].statusString = 'eingegangen';
	await kommOneAnswers(`${api}/uebersicht_ebene_6_0.json`, overview);
	for (const v of [0, 1])
		await kommOneAnswers(`${api}/ergebnis_ebene_6_id_${stations[1].id}_${v}.json`, {
			Komponente: { hinweis_auszaehlung: 'Es haben zu wenige Wähler ihre Stimme abgegeben.' }
		});
	await crawl(page.request, btw, { fullRun: true });
	await page.goto(`/admin/qualitaet?wahl=${btw.type}&datum=${btw.date}`);
	await expect(
		page
			.locator('section.card')
			.filter({ has: page.getByRole('heading', { name: 'Gemeinden mit fehlenden Wahlbezirken' }) })
	).toContainText('Keine Auffälligkeiten');
	await openMap(page, `wahl=2&datum=2021-09-26&stimme=z&gebiet=${BOEBLINGEN.rs}`);
	const others = { ...BOEBLINGEN, stations: stations.filter((s) => s !== stations[1]) };
	await expect(partyRow(page, 'CDU')).toContainText(pct(totals(btw, [others], 1).share('CDU')));
	await expect(page.getByText(/^Für .* Wahlbezirken/)).toHaveCount(0);

	await resetKommOne();
	await crawl(page.request, btw, { fullRun: true });
});

test('crawling a Gemeinderatswahl again still counts the Gemeinden with results as done', async ({
	page
}) => {
	await recrawlOnAdminPage(page, electionOf(GEMEINDERAT, '2024-06-09'), 'Gemeinderatswahl');
});

test('the map of a Regionalwahl has only the Gemeinden that vote', async ({ page }) => {
	const regional = electionOf(REGIONALWAHL, '2024-06-09');
	await crawl(page.request, regional);
	await openMap(page, 'wahl=6&datum=2024-06-09&ebene=Gemeinde');
	// The areas of the election before are on the map.
	await expect.poll(() => areaAt(page, 0.5, 0.5)).not.toBeNull();
	await page.getByLabel('Wahl', { exact: true }).selectOption({ label: 'Regionalwahl' });
	await expect(statusLine(page)).toContainText(/^5 Gemeinden/i);

	const voting = regional.gemeinden.map((g) => g.name);
	await expect(async () => {
		const seen = new Set<string>();
		for (let x = 0.1; x < 1; x += 0.1)
			for (let y = 0.1; y < 1; y += 0.1) {
				const name = await areaAt(page, x, y);
				if (name) seen.add(name.split(',')[0]);
			}
		expect(seen.size).toBeGreaterThan(0);
		expect(voting).toEqual(expect.arrayContaining([...seen]));
	}).toPass();
});

// Last: without the fix it takes the app down with it.
test('the app survives a crawl whose end it cannot store', async ({ page }) => {
	await query(
		(sql) => sql`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql
			AS 'BEGIN RAISE EXCEPTION ''disk full''; END'`
	);
	await query(
		(sql) => sql`CREATE TRIGGER refuse BEFORE UPDATE ON crawl_run FOR EACH ROW
			WHEN (NEW.status <> 'running') EXECUTE FUNCTION refuse()`
	);
	try {
		const e = electionOf(EUROPA, '2024-06-09');
		await page.request.post('/admin/crawl', {
			data: { date: e.date, electionTypeId: e.type, parallel: 8 }
		});
		await page.goto('/admin');
		await expect(page.getByText(/disk full|Failed query/).first()).toBeVisible({
			timeout: 30_000
		});
		expect((await page.request.get('/healthz')).ok()).toBe(true);
	} finally {
		await query((sql) => sql`DROP FUNCTION refuse CASCADE`);
		await query((sql) => sql`DELETE FROM crawl_run WHERE status = 'running'`);
	}
	// And the next one can start.
	await crawl(page.request, electionOf(EUROPA, '2024-06-09'));
});

test.describe('result pages since 2026', () => {
	test.use({ actionTimeout: 15_000 });
	const { first, runoff, question } = PAGE_VOTES;
	const named = (name: string) => name.split(', ').reverse().join(' ');
	// Days that exist only here would be counted by the tests above if this file runs again.
	test.afterAll(async () => {
		await query(async (sql) => {
			for (const table of ['election_candidate', 'local_vote', 'elections'])
				await sql`DELETE FROM ${sql(table)} WHERE election_id < 0`;
			return [];
		});
	});

	test('a typed-in day is searched in every Gemeinde, and the runoff recognised', async ({
		page
	}) => {
		test.slow(); // Two crawls.
		await page.goto('/admin');
		await page.getByLabel('Wahlart').selectOption({ label: 'Bürgermeisterwahl' });
		// The runoff first: the order must not matter.
		for (const e of [runoff, first]) {
			await page.getByLabel('Wahltag').fill(e.date);
			await page.getByRole('button', { name: 'Tag absuchen' }).click();
			const last = () =>
				query(
					(sql) => sql`SELECT date::text, status, city_status->${String(LEONBERG.rs)} AS city
						FROM crawl_run ORDER BY id DESC LIMIT 1`
				);
			await expect
				.poll(last, { timeout: 60_000 })
				.toEqual([{ date: e.date, status: 'done', city: 'done' }]);
			await expect(page.getByRole('button', { name: 'Tag absuchen' })).toBeEnabled();
		}
		// The new days can be chosen now, without loading the page again.
		await page.getByRole('combobox', { name: /^Gemeinde/ }).selectOption(String(LEONBERG.rs));
		await expect(page.getByLabel('Wahldatum').locator('option')).toHaveCount(2);

		await page.goto(`/gemeinde/${LEONBERG.rs}`);
		const rounds = page.locator('#wahl-7').getByRole('article');
		await expect(rounds).toHaveCount(2);
		for (const [i, e] of [runoff, first].entries()) {
			const r = whole(e, LEONBERG);
			await expect(rounds.nth(i)).toContainText(e.date.split('-').reverse().join('.'));
			await expect(rounds.nth(i)).toContainText(pct((r.voters / r.eligible) * 100));
			for (const [name, votes] of r.votes) {
				const row = rounds
					.nth(i)
					.getByRole('listitem')
					.filter({ hasText: named(name) });
				await expect(row).toContainText(votes.toLocaleString('de-DE'));
			}
		}
		const [[winner]] = [...whole(runoff, LEONBERG).votes].sort((a, b) => b[1] - a[1]);
		await expect(rounds.nth(0)).toContainText('Stichwahl');
		await expect(rounds.nth(0)).toContainText(`Gewählt: ${named(winner)}`);
		await expect(rounds.nth(1)).not.toContainText('Gewählt:');
	});

	test('a page whose address cannot be guessed is added by it', async ({ page }) => {
		await page.goto('/admin');
		await page.getByLabel('Wahlart').selectOption({ label: 'Bürgerentscheid' });
		const add = async (url: string) => {
			await page.getByLabel('Adresse einer Ergebnisseite').fill(url);
			await page.getByRole('button', { name: 'Seite übernehmen' }).click();
		};
		await add(`https://example.org${pagePath(question)}index.html`);
		await expect(page.getByText('Das ist keine Adresse')).toBeVisible();
		await add(`${KOMM_ONE_URL}${pagePath({ ...question, slot: '7' })}index.html`);
		await expect(page.getByText('gibt es keine Ergebnisseite')).toBeVisible();
		await add(`${KOMM_ONE_URL}${pagePath(question)}index.html`);
		await expect(page.getByText(`Ergebnis übernommen: ${BOEBLINGEN.name}`)).toBeVisible();

		await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
		const section = page.locator('#wahl-9');
		const r = whole(question, BOEBLINGEN);
		await expect(section).toContainText(question.question!);
		await expect(section).toContainText(pct((r.votes.get('Ja')! / r.valid) * 100));
		// Published without the number of those entitled to vote.
		await expect(section).toContainText(pct((r.voters / r.eligible) * 100));
		await expect(section).toContainText(
			`Quorum von ${Math.ceil(r.eligible * 0.2).toLocaleString('de-DE')} Stimmen erreicht`
		);
	});

	test('only an admin can add a page', async ({ browser }) => {
		const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
		const res = await visitor.request.post('/admin/result-page', {
			data: { url: `${KOMM_ONE_URL}${pagePath(question)}index.html` },
			maxRedirects: 0
		});
		expect(res.ok()).toBe(false);
		await visitor.close();
	});
});
