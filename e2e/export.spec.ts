import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { EXPORT_FILES } from '../src/lib/csv-export/files.ts';
import {
	BOEBLINGEN,
	GEMEINDERAT,
	candidatesOf,
	electionOf,
	stationResult,
	totals
} from './support/data.ts';
import { ORIGIN } from './support/env.ts';
import { expect, test } from './support/test.ts';

const gr24 = electionOf(GEMEINDERAT, '2024-06-09');

/** Opens the export page with an election and Böblingen chosen. */
async function choose(page: Page, kinds: string[], election = 'Gemeinderatswahl 09.06.2024') {
	await page.goto('/daten');
	await expect(async () => {
		await page.locator('.election select').selectOption({ label: election });
		await page.getByRole('searchbox').fill('Böblingen, Stadt');
		await expect(page.locator('label.gemeinde')).toHaveCount(1, { timeout: 500 });
	}).toPass();
	// Every Gemeinde with results is chosen at first.
	await page.getByRole('button', { name: 'Auswahl leeren' }).click();
	await page.locator('label.gemeinde').getByRole('checkbox').check();
	for (const box of await page.locator('.kind').getByRole('checkbox').all())
		await box.setChecked(kinds.includes((await box.getAttribute('name'))!));
}

async function download(page: Page) {
	const [file] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: /Download starten/ }).click()
	]);
	return { name: file.suggestedFilename(), data: await readFile(await file.path()) };
}

const lines = (data: Buffer) =>
	data
		.toString('utf8')
		.replace(/^\uFEFF/, '')
		.trim()
		.split(/\r?\n/);

for (const { kind, file, rows, contains } of [
	{ kind: 'meta', file: EXPORT_FILES.meta, rows: 1, contains: 'Böblingen' },
	{
		kind: 'aggregate',
		file: EXPORT_FILES.aggregate,
		rows: gr24.lists.length,
		contains: String(totals(gr24, [BOEBLINGEN]).votes.get('CDU'))
	},
	{
		kind: 'ps',
		file: EXPORT_FILES.psByParty,
		rows: gr24.lists.length * BOEBLINGEN.stations.length,
		contains: String(stationResult(gr24, BOEBLINGEN, BOEBLINGEN.stations[0], 0).lists[0].votes)
	},
	{
		kind: 'metaPs',
		file: EXPORT_FILES.metaPs,
		rows: BOEBLINGEN.stations.length,
		contains: 'Musterstraße 1 12345 Böblingen'
	}
]) {
	test(`${file.name} for one Gemeinde`, async ({ page }) => {
		await choose(page, [kind]);
		if (kind === 'ps') await page.getByLabel(/Pro Kandidat:in/).uncheck();
		const { name, data } = await download(page);
		expect(name).toBe(file.name);
		const [header, ...body] = lines(data);
		expect(header).toBe(file.columns.join(','));
		expect(body).toHaveLength(rows);
		expect(body.join('\n')).toContain(contains);
	});
}

test('addresses from the html5 export', async ({ page }) => {
	await choose(page, ['metaPs'], 'Landtagswahl 14.03.2021');
	const text = (await download(page)).data.toString();
	expect(text.match(/Musterweg 2, 12345 Böblingen/g)).toHaveLength(
		BOEBLINGEN.stations.filter((s) => !s.postal).length
	);
});

test('results per candidate', async ({ page }) => {
	await choose(page, ['ps']);
	await page.getByLabel(/Pro Kandidat:in/).check();
	const { name, data } = await download(page);
	expect(name).toBe(EXPORT_FILES.psByCandidate.name);
	for (const person of candidatesOf(BOEBLINGEN, 0, gr24.lists))
		expect(data.toString()).toContain(person);
});

test('several files come as a ZIP', async ({ page }) => {
	await choose(page, ['meta', 'aggregate']);
	const { name, data } = await download(page);
	expect(name).toMatch(/\.zip$/);
	expect(data.subarray(0, 2).toString()).toBe('PK');
	for (const f of [EXPORT_FILES.meta, EXPORT_FILES.aggregate])
		expect(data.includes(f.name)).toBe(true);
});

test('nothing can be downloaded without a Gemeinde or a file', async ({ page }) => {
	await choose(page, []);
	await expect(page.getByRole('button', { name: 'Keine Datenart gewählt' })).toBeDisabled();
	await page.getByRole('button', { name: 'Auswahl leeren' }).click();
	await expect(page.getByRole('button', { name: 'Keine Gemeinden gewählt' })).toBeDisabled();
});

test('a day that does not exist is refused, not a server error', async ({ request }) => {
	for (const day of ['2025-02-31', '2025-13-01', '0000-01-01']) {
		expect((await request.get(`/api/live?wahl=6&datum=${day}`)).status()).toBe(400);
		expect((await request.get(`/daten/export/6/${day}.zip`)).status()).toBe(404);
		const form = { rs: String(BOEBLINGEN.rs), electionType: '6', date: day, meta: 'on' };
		const post = await request.post('/daten/export', { form, headers: { Origin: ORIGIN } });
		expect(post.status()).toBe(400);
	}
});

test('numbers too large for the database are refused, not a server error', async ({ request }) => {
	const tooLarge = '99999999999999999999';
	const live = await request.get(`/api/live?wahl=${tooLarge}&datum=2024-06-09`);
	expect(live.status()).toBe(400);
	expect((await request.get(`/daten/export/${tooLarge}/2024-06-09.zip`)).status()).toBe(404);
	const valid = { rs: String(BOEBLINGEN.rs), electionType: '6', date: '2024-06-09', meta: 'on' };
	for (const wrong of [{ rs: tooLarge }, { electionType: tooLarge }]) {
		const form = { ...valid, ...wrong };
		const post = await request.post('/daten/export', { form, headers: { Origin: ORIGIN } });
		expect(post.status()).toBe(400);
	}
});

for (const [locale, noGemeinde, noElection, noKind, noStations] of [
	[
		'de',
		'Mindestens eine Gemeinde muss ausgewählt werden.',
		'Wahl muss ausgewählt werden.',
		'Mindestens eine Datenart muss ausgewählt werden.',
		'Keine Wahlbezirke gefunden'
	],
	[
		'en',
		'Select at least one municipality.',
		'Select an election.',
		'Select at least one kind of data.',
		'No polling districts found'
	]
])
	test(`refusals are in the visitor's language: ${locale}`, async ({ request }) => {
		const headers = {
			Origin: ORIGIN,
			Accept: 'application/json',
			Cookie: `PARAGLIDE_LOCALE=${locale}`
		};
		const rs = String(BOEBLINGEN.rs);
		const election = { electionType: '6', date: '2024-06-09' };
		for (const [form, message] of [
			[{ ...election, meta: 'on' }, noGemeinde],
			[{ rs, meta: 'on' }, noElection],
			[{ rs, ...election }, noKind]
		] as const) {
			const res = await request.post('/daten/export', { form, headers });
			expect(res.status()).toBe(400);
			expect((await res.json()).message).toBe(message);
		}
		const res = await request.get('/api/wahlbezirke/99999999999/6', { headers });
		expect(res.status()).toBe(404);
		expect((await res.json()).message).toBe(noStations);
	});

test('the fixed link has every file and the sources', async ({ request }) => {
	const res = await request.get('/daten/export/6/2024-06-09.zip');
	expect(res.status()).toBe(200);
	const zip = await res.body();
	for (const name of [EXPORT_FILES.meta.name, EXPORT_FILES.psByCandidate.name, 'QUELLEN.txt'])
		expect(zip.includes(name)).toBe(true);
	expect((await request.get('/daten/export/6/1999-01-01.zip')).status()).toBe(404);
});
