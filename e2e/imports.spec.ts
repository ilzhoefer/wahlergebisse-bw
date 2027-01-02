import {
	BOEBLINGEN,
	FREIBURG,
	GOEPPINGEN,
	HERRENBERG,
	KARLSRUHE,
	LANDTAG,
	LEONBERG,
	STUTTGART,
	electionOf,
	inWahlkreis,
	totals,
	type Gemeinde
} from './support/data.ts';
import { expect, openMap, partyRow, pct, test } from './support/test.ts';

/** The two Landtagswahlen that don't come from komm.one's API, see support/fake-landtag.ts. */
const ltw21 = electionOf(LANDTAG, '2021-03-14');
const ltw26 = electionOf(LANDTAG, '2026-03-08');
const LTW21 = 'wahl=3&datum=2021-03-14';
const LTW26 = 'wahl=3&datum=2026-03-08';

test.describe('Landtagswahl 2021, from the html5 export', () => {
	for (const { gemeinde, how, candidate } of [
		{ gemeinde: BOEBLINGEN, how: 'its own export', candidate: 'Mustermann-W5K1' },
		{ gemeinde: LEONBERG, how: 'its own export', candidate: 'Mustermann-W6K1' },
		{
			gemeinde: HERRENBERG,
			how: "names from the Wahlkreis's other Gemeinde",
			candidate: 'Mustermann-W6K1'
		},
		{ gemeinde: GOEPPINGEN, how: "its Landkreis's export", candidate: 'Mustermann-W10K1' }
	])
		test(`${gemeinde.name}: ${how}`, async ({ page }) => {
			await openMap(page, `${LTW21}&gebiet=${gemeinde.rs}`);
			const result = totals(ltw21, [gemeinde]);
			for (const list of result.votes.keys())
				await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
			await expect(partyRow(page, 'CDU')).toContainText(candidate);
		});

	// Three ways to learn which Wahlbezirk belongs to which Wahlkreis.
	for (const { gemeinde, how, wks } of [
		{ gemeinde: STUTTGART, how: 'a list for each', wks: [1, 2, 3, 4] },
		{ gemeinde: FREIBURG, how: 'a list for only one of them', wks: [46, 47] },
		{ gemeinde: KARLSRUHE, how: 'results from the API, lists from the export', wks: [27, 28] }
	])
		test(`the Wahlkreise of ${gemeinde.name}: ${how}`, async ({ page }) => {
			for (const wk of wks) {
				await openMap(page, `${LTW21}&ebene=Wahlkreis&wk=${wk}`);
				const result = totals(ltw21, inWahlkreis(wk, ltw21.gemeinden));
				for (const list of ['CDU', 'GRÜNE'])
					await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
			}
		});
});

test.describe('Landtagswahl 2026, from the Statistisches Landesamt', () => {
	for (const vote of [0, 1])
		test(`${['Erststimmen', 'Zweitstimmen'][vote]} of a Gemeinde`, async ({ page }) => {
			await openMap(page, `${LTW26}&stimme=${'ez'[vote]}&gebiet=${BOEBLINGEN.rs}`);
			// Without the Briefwahlbezirk that several Gemeinden share.
			const result = totals(ltw26, [BOEBLINGEN], vote);
			for (const list of ['CDU', 'GRÜNE', 'SPD', 'AfD', 'FDP'])
				await expect(partyRow(page, list)).toContainText(pct(result.share(list)));
		});

	test('a Wahlkreis of a city with several', async ({ page }) => {
		for (const wk of [27, 28]) {
			await openMap(page, `${LTW26}&stimme=z&ebene=Wahlkreis&wk=${wk}`);
			const result = totals(ltw26, inWahlkreis(wk, [KARLSRUHE]), 1);
			await expect(partyRow(page, 'GRÜNE')).toContainText(pct(result.share('GRÜNE')));
		}
	});

	test('its candidates, each in their own Wahlkreis', async ({ page }) => {
		for (const wk of [27, 28]) {
			await openMap(page, `${LTW26}&stimme=e&ebene=Wahlkreis&wk=${wk}`);
			await expect(partyRow(page, 'CDU')).toContainText(`Mustermann-W${wk}K1`);
		}
	});

	test('a Wahlbezirk with its share of the postal votes', async ({ page }) => {
		await openMap(page, `${LTW26}&stimme=z&gebiet=${STUTTGART.rs}&wb=006-11`);
		// 006-61 serves only this one, so its votes count in full.
		const both: Gemeinde = {
			...STUTTGART,
			stations: STUTTGART.stations.filter((s) => /^006-[16]1 /.test(s.name))
		};
		const result = totals(ltw26, [both], 1);
		await expect(partyRow(page, 'GRÜNE')).toContainText(pct(result.share('GRÜNE')));
	});

	test('candidates, also without a Landesliste', async ({ page }) => {
		// "Mustermann-W5K6, Erika" on the Wahlkreis's page, in the column for other parties.
		for (const name of ['Max Mustermann-W5K1', 'Erika Mustermann-W5K6']) {
			await page.goto(`/kandidat/${encodeURIComponent(name)}`);
			await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
			await expect(page.getByRole('row').filter({ hasText: '08.03.2026' })).toContainText(
				'Landtagswahl'
			);
		}
	});
});
