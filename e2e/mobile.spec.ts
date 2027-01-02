import { BOEBLINGEN, HERRENBERG } from './support/data.ts';
import { expect, openMap, test } from './support/test.ts';

// Nothing may stick out sideways on a phone.
for (const path of [
	`/?wahl=6&datum=2024-06-09&gebiet=${BOEBLINGEN.rs}`,
	`/gemeinde/${BOEBLINGEN.rs}`,
	'/listenspringer',
	`/vor-ort?gebiet=${HERRENBERG.rs}`,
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

test('a tap names the Wahlbezirk of a tick', async ({ page }) => {
	await page.goto(`/gemeinde/${BOEBLINGEN.rs}`);
	const line = page.locator('#wahl-2 .line').first();
	const first = /^M([\d.]+)/.exec((await line.locator('path').getAttribute('d'))!)![1];
	const scaleEnd = (await line.locator('svg').getAttribute('viewBox'))!.split(' ')[2];
	await expect(async () => {
		const { width, height } = (await line.boundingBox())!;
		await line.tap({
			position: { x: (Number(first) / Number(scaleEnd)) * width, y: height / 2 }
		});
		await expect(line.locator('.tip')).toContainText('Musterschule', { timeout: 500 });
	}).toPass();
	await page.locator('#wahl-2 h2').tap();
	await expect(line.locator('.tip')).toHaveCount(0);
});
