import AxeBuilder from '@axe-core/playwright';
import {
	expect,
	test as base,
	type APIRequestContext,
	type Locator,
	type Page,
	type Route
} from '@playwright/test';
import type { Election } from './data.ts';
import { KOMM_ONE_URL } from './env.ts';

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

/** Hands the map's GraphQL requests of one kind ("RegionData", "RegionBreakdowns", "Parties") to
 * `handle`, with their variables. */
export const onQuery = (
	page: Page,
	name: string,
	handle: (route: Route, variables: Record<string, unknown>) => Promise<unknown>
) =>
	page.route('**/graphql*', (route) => {
		const request = route.request();
		// Long ones are posted, the others are in the address.
		const sent = request.postDataJSON() ?? Object.fromEntries(new URL(request.url()).searchParams);
		if (!sent.query.startsWith(`query ${name}Query`)) return route.fallback();
		const { variables } = sent;
		return handle(route, typeof variables === 'string' ? JSON.parse(variables) : variables);
	});

/** Name of the area under the cursor at a point of the map (shares of its width and height), or null. */
export async function areaAt(page: Page, x: number, y: number): Promise<string | null> {
	const box = (await page.locator('canvas.maplibregl-canvas').boundingBox())!;
	const at = [box.x + box.width * x, box.y + box.height * y] as const;
	await page.mouse.move(at[0] - 2, at[1]);
	await page.mouse.move(...at);
	const name = page.locator('.hover-card .name');
	// The card follows with the next frame.
	await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
	return (await name.count()) ? (await name.innerText()).trim() : null;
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

/**
 * Makes the fake komm.one answer `path` with `body` from now on: a string as it is, anything else as
 * JSON, null as a 404. Only for recrawl.spec.ts, which undoes it after every test.
 */
export async function kommOneAnswers(path: string, body: unknown) {
	const res = await fetch(KOMM_ONE_URL + path, { method: 'PUT', body: JSON.stringify(body) });
	expect(res.ok).toBe(true);
}
/** What the fake komm.one answers at the moment, to change a part of it. */
export const kommOneAnswer = async (path: string) => (await fetch(KOMM_ONE_URL + path)).json();
/** Nothing is answered any more, until `resetKommOne`. */
export const kommOneIsDown = () => kommOneAnswers('/*', true);
export const resetKommOne = () => fetch(KOMM_ONE_URL, { method: 'DELETE' });

/** When an election's last crawl ended. */
const crawledAt = async (request: APIRequestContext, e: Pick<Election, 'type' | 'date'>) =>
	(await (await request.get(`/api/live?wahl=${e.type}&datum=${e.date}`)).json()).updatedAt;

/** Crawls an election through the admin API (with an admin's `request`) and waits for the end. */
export async function crawl(
	request: APIRequestContext,
	e: Pick<Election, 'type' | 'date'>,
	options: { fullRun?: boolean } = {}
) {
	const before = await crawledAt(request, e);
	const started = await request.post('/admin/crawl', {
		data: { date: e.date, electionTypeId: e.type, parallel: 8, ...options }
	});
	expect(await started.json()).toEqual({ started: true });
	await expect
		.poll(() => crawledAt(request, e), { timeout: 60_000, intervals: [250] })
		.not.toBe(before);
}

/** The map's legend once a crawl has ended; the other Gemeinden of the database have no election. */
export async function expectOutcome(page: Page, done: number) {
	const count = (status: string) =>
		page.locator('.legend .row', { hasText: status }).locator('.count');
	await expect(count('Fertig')).toHaveText(String(done));
	await expect(count('Übersprungen')).not.toHaveText('0');
	await expect(count('In Bearbeitung')).toHaveText('0');
}

/** Starts a crawl of an election that has results already, as an admin would, and checks its outcome. */
export async function recrawlOnAdminPage(page: Page, e: Election, label: string) {
	test.slow(); // A whole crawl.
	await page.goto('/admin');
	await page.getByLabel('Wahlart').selectOption({ label });
	await page.getByLabel('Wahldatum').selectOption(e.date);
	const before = await crawledAt(page.request, e);
	await page.getByRole('button', { name: /^(Erneut abrufen|Crawl starten)$/ }).click();
	// With nothing new to fetch it can be over before the page was seen to say that it runs. Opened
	// again, the page shows this run and not the one before.
	await expect.poll(() => crawledAt(page.request, e), { timeout: 60_000 }).not.toBe(before);
	await page.reload();
	await expect(page.getByText(/abgeschlossen in/)).toBeVisible();
	await expectOutcome(page, e.gemeinden.length);
}
