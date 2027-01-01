import AxeBuilder from '@axe-core/playwright';
import { BOEBLINGEN, GEMEINDERAT, candidatesOf, electionOf } from './support/data.ts';
import { ADMIN_STATE } from './support/env.ts';
import { expect, test } from './support/test.ts';

const person = candidatesOf(BOEBLINGEN, 0, electionOf(GEMEINDERAT, '2024-06-09').lists)[5];

const PAGES = [
	'/?wahl=2&datum=2025-02-23',
	`/?wahl=6&datum=2024-06-09&gebiet=${BOEBLINGEN.rs}`,
	'/?wahl=2&datum=2025-02-23&modus=veraenderung',
	`/gemeinde/${BOEBLINGEN.rs}`,
	`/kandidat/${encodeURIComponent(person)}`,
	'/listenspringer',
	'/daten',
	'/datenformat',
	'/ueber',
	'/impressum',
	'/datenschutz',
	'/admin/login'
];

/** WCAG 2.1 A and AA, as far as a machine can tell. */
async function scan(page: import('@playwright/test').Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	expect(
		violations.map(
			(v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`
		)
	).toEqual([]);
}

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
