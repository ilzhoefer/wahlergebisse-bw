import {
	BOEBLINGEN,
	GEMEINDERAT,
	GOEPPINGEN,
	HERRENBERG,
	candidatesOf,
	electionOf
} from './support/data.ts';
import { ADMIN_STATE } from './support/env.ts';
import { expect, scan, test } from './support/test.ts';

const person = candidatesOf(BOEBLINGEN, 0, electionOf(GEMEINDERAT, '2024-06-09').lists)[5];

const PAGES = [
	'/?wahl=2&datum=2025-02-23',
	`/?wahl=6&datum=2024-06-09&gebiet=${BOEBLINGEN.rs}`,
	'/?wahl=2&datum=2025-02-23&modus=veraenderung',
	'/?wahl=2&datum=2025-02-23&modus=briefwahl',
	`/gemeinde/${BOEBLINGEN.rs}`,
	`/gemeinde/${HERRENBERG.rs}`,
	`/vor-ort?gebiet=${HERRENBERG.rs}`,
	`/vor-ort?art=buergerentscheid&karte=beteiligung&gebiet=${GOEPPINGEN.rs}`,
	`/kandidat/${encodeURIComponent(person)}`,
	'/listenspringer',
	'/daten',
	'/datenformat',
	'/ueber',
	'/impressum',
	'/datenschutz',
	'/admin/login'
];

for (const path of PAGES)
	test(`accessibility of ${path}`, async ({ page }) => {
		await page.goto(path);
		if (path.startsWith('/?')) await expect(page.locator('.row').first()).toBeVisible();
		await scan(page);
	});

test.describe('admin', () => {
	test.use({ storageState: ADMIN_STATE });
	for (const path of ['/admin', '/admin/qualitaet', '/admin/zeitplan'])
		test(`accessibility of ${path}`, async ({ page }) => {
			await page.goto(path);
			await expect(page).toHaveURL(path);
			await scan(page);
		});
});
