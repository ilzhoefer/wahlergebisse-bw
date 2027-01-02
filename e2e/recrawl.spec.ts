import {
	BOEBLINGEN,
	BUNDESTAG,
	GEMEINDERAT,
	OPEN_DATA_GEMEINDE,
	electionOf
} from './support/data.ts';
import { ADMIN_STATE, KOMM_ONE_URL } from './support/env.ts';
import {
	crawl,
	expect,
	kommOneAnswers,
	openMap,
	partyRow,
	pct,
	recrawlOnAdminPage,
	resetKommOne,
	test
} from './support/test.ts';

/** What a second crawl of an election does to its data. Runs after all other specs, one test at a time. */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ADMIN_STATE });
test.beforeEach(() => test.setTimeout(90_000));
test.afterEach(async () => {
	await resetKommOne();
});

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

test('crawling a Gemeinderatswahl again still counts the Gemeinden with results as done', async ({
	page
}) => {
	await recrawlOnAdminPage(page, electionOf(GEMEINDERAT, '2024-06-09'), 'Gemeinderatswahl');
});
