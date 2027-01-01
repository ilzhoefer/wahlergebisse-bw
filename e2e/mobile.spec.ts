import { BOEBLINGEN } from './support/data.ts';
import { expect, openMap, test } from './support/test.ts';

// Nothing may stick out sideways on a phone.
for (const path of [
	`/?wahl=6&datum=2024-06-09&gebiet=${BOEBLINGEN.rs}`,
	`/gemeinde/${BOEBLINGEN.rs}`,
	'/listenspringer',
	'/daten',
	'/ueber'
])
	test(`${path} fits a phone`, async ({ page }) => {
		await page.goto(path);
		await expect(page.locator('.map-root')).toBeVisible();
		const [content, screen] = await page.evaluate(() => [
			document.documentElement.scrollWidth,
			document.documentElement.clientWidth
		]);
		expect(content).toBeLessThanOrEqual(screen);
	});

test('the search works on a phone', async ({ page }) => {
	await openMap(page, 'wahl=6&datum=2024-06-09');
	await page.getByRole('combobox', { name: 'Suche' }).fill('Konstanz');
	await page
		.getByRole('option', { name: /Konstanz/ })
		.first()
		.click();
	await expect(page).toHaveURL(/gebiet=/);
});

test('the table of Wahlbezirke scrolls on its own', async ({ page }) => {
	await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
	const section = page.locator('#wahl-2 .wahlbezirke');
	await expect(async () => {
		await section.getByRole('button', { name: /Wahlbezirke anzeigen/ }).click({ timeout: 500 });
		await expect(section.locator('.all')).toBeVisible({ timeout: 2000 });
	}).toPass();
	const [content, screen] = await page.evaluate(() => [
		document.documentElement.scrollWidth,
		document.documentElement.clientWidth
	]);
	expect(content).toBeLessThanOrEqual(screen);
});
