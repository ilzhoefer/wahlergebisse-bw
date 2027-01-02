import { BUNDESTAG, GEMEINDERAT, OPEN_DATA_GEMEINDE, electionOf } from './support/data.ts';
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

	test('is still there after a full reload', async ({ page }) => {
		await crawl(page.request, btw, { fullRun: true });
		await openMap(page, map);
		await expect(partyRow(page, 'CDU')).toBeVisible();
	});
});

test('crawling a Gemeinderatswahl again still counts the Gemeinden with results as done', async ({
	page
}) => {
	await recrawlOnAdminPage(page, electionOf(GEMEINDERAT, '2024-06-09'), 'Gemeinderatswahl');
});
