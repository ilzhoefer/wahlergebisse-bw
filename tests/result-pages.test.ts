/**
 * How komm.one's result pages since 2026 are read (src/lib/server/scraper/resultPages.ts), in both kinds.
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { PAGE_VOTES, whole } from '../e2e/support/data';
import { appFile, htmlPage } from '../e2e/support/fake-result-pages';
import {
	firstNameFirst,
	parsePageUrl,
	readAppPage,
	readHtmlPage,
	resultOf
} from '../src/lib/server/scraper/resultPages';

const { first, question } = PAGE_VOTES;

test('both kinds of page give the same result', () => {
	for (const e of [first, question]) {
		const { votes, eligible, voters, invalid, valid } = whole(e, e.gemeinden[0]);
		const isQuestion = e === question;
		const pages = [readHtmlPage(htmlPage(e)), readAppPage(appFile(e), 1)];
		for (const page of pages) {
			expect(page?.title).toBe(e.title);
			expect(resultOf(page!, e.type)).toMatchObject({
				question: isQuestion ? e.question! : null,
				// Not published for a Bürgerentscheid.
				eligible: isQuestion ? null : eligible,
				voters,
				invalid,
				valid,
				complete: true,
				options: e.lists.map((l) => ({
					name: firstNameFirst(l.name),
					votes: votes.get(l.name)!,
					color: l.color
				}))
			});
			expect(page!.turnout).toBeCloseTo((voters / eligible) * 100, 1);
		}
	}
	const { eligible } = whole(question, question.gemeinden[0]);
	expect(resultOf(readHtmlPage(htmlPage(question))!, question.type)?.quorum).toBe(
		Math.ceil(eligible * 0.2)
	);
});

test('an interim result is complete once everything is counted', () => {
	const complete = (status: string) =>
		resultOf(readHtmlPage(htmlPage(first, status))!, first.type)?.complete;
	expect(complete('Zwischenergebnis, Ausgezählte Gebiete: 3 von 15, 20:13:00')).toBe(false);
	expect(complete('Zwischenergebnis, Ausgezählte Gebiete: 15 von 15, 21:48:32')).toBe(true);
	expect(complete('Zwischenergebnis')).toBe(false);
	expect(complete('Vorläufiges Ergebnis, 10.03.2026, 14:07:09')).toBe(true);
});

test('a page without a table has no result, other HTML is no page', () => {
	const noTable = htmlPage(first, 'Kein Eingang').replace(/<table[\s\S]*<\/table>/, '');
	expect(resultOf(readHtmlPage(noTable)!, first.type)).toBeNull();
	expect(readHtmlPage('<h1>404</h1>')).toBeNull();
	expect(readAppPage({ content: [] }, 0)).toBeNull();
});

test('those written in by hand are one row', () => {
	const row = (name: string, votes: string) => ({ cells: [name, votes], color: null });
	const page = {
		title: '',
		status: '',
		text: '',
		turnout: null,
		heads: [],
		rows: [
			row('Mustermann, Max', '1.046'),
			row('Mustermann, Erika', '-'),
			row('Wähler benannte Personen', '-'),
			row('Sonstiger Bewerber', '3'),
			row('Sonstiger Bewerber', '45'),
			row('Gültige Stimmen', '1.094')
		]
	};
	expect(resultOf(page, 7)?.options).toEqual([
		{ name: 'Max Mustermann', votes: 1046, color: null },
		{ name: 'Erika Mustermann', votes: 0, color: null },
		{ name: 'Sonstiger Bewerber', votes: 48, color: null }
	]);
});

test('titles stay in front of the name', () => {
	expect(firstNameFirst('Prof. Dr. Mustermann, Max')).toBe('Prof. Dr. Max Mustermann');
	expect(firstNameFirst('Sonstige')).toBe('Sonstige');
});

test("only addresses of komm.one's pages are accepted", () => {
	const good =
		'https://wahlergebnisse.komm.one/21/produktion/8115013/01-2026/20260308/buergerentscheid/index.html';
	expect(parsePageUrl(good)).toMatchObject({
		ags: 8115013,
		date: '2026-03-08',
		electionTypeId: 9,
		base: good.replace('index.html', '')
	});
	for (const bad of [
		good.replace('wahlergebnisse.komm.one', 'example.org'),
		good.replace('wahlergebnisse.komm.one', 'wahlergebnisse.komm.one.example.org'),
		good.replace('wahlergebnisse.komm.one', 'wahlergebnisse.komm.one@example.org'),
		good.replace('01-2026', '..'),
		good.replace('20260308', '20261345'),
		good.replace('20260308', '20240609'),
		good.replace('buergerentscheid', 'landtagswahl')
	])
		expect(parsePageUrl(bad)).toBeNull();
});
