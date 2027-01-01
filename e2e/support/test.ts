import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Locator, type Page } from '@playwright/test';

/**
 * `test` with two additions to every page: the base map comes from here instead of the internet, and a
 * JavaScript error or a request to another host fails the test.
 */
export const test = base.extend({
	page: async ({ page, baseURL }, use) => {
		const problems: string[] = [];
		page.on('pageerror', (e) => problems.push(`JavaScript error: ${e.message}`));
		await page.route(
			(url) => url.protocol.startsWith('http') && url.origin !== baseURL,
			(route) => {
				const url = route.request().url();
				if (!url.startsWith('https://tiles.openfreemap.org/')) problems.push(`request to ${url}`);
				if (url.includes('/styles/'))
					return route.fulfill({
						json: {
							version: 8,
							glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
							sources: {},
							layers: []
						}
					});
				return route.fulfill({ contentType: 'application/x-protobuf', body: '' });
			}
		);
		await use(page);
		expect(problems).toEqual([]);
	}
});
export { expect };

/** "32,9 %", as the app writes shares. */
export const pct = (n: number) => new RegExp(`(?<![\\d,])${n.toFixed(1).replace('.', ',')}\\s%`);

/** A party's row in the map's side panel. */
export const partyRow = (page: Page, party: string): Locator =>
	page
		.locator('.row')
		// "CDU", "CDU ▸" (opens the candidates) or "CDU / <candidate>" (Erststimme)
		.filter({
			has: page.locator('.primary', { hasText: new RegExp(`^\\s*${party}\\s*([▸▾/]|$)`) })
		});

/** The line at the bottom of the map: how many areas it shows, and of which election. */
export const statusLine = (page: Page): Locator => page.locator('.status-line');

/** Opens a map link and waits until the page reacts to clicks and has its data. */
export async function openMap(page: Page, query: string) {
	await page.goto(`/?${query}`);
	await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
	await expect(statusLine(page)).toContainText('·');
}

/** WCAG 2.1 A and AA, as far as a machine can tell. */
export async function scan(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	expect(
		violations.map(
			(v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`
		)
	).toEqual([]);
}
