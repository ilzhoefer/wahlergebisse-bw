/**
 * Who won a Bürgermeisterwahl and what a Bürgerentscheid decided (src/lib/localVote.ts), and how the
 * figures are read from komm.one (src/lib/server/scraper/localVotes.ts).
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { decisionOf, electedMayor } from '../src/lib/localVote';
import { parseLocalVote, runoffDate } from '../src/lib/server/scraper/localVotes';

const vote = (votes: Record<string, number>, more = {}) => {
	const options = Object.entries(votes).map(([name, n]) => ({ name, votes: n }));
	const valid = options.reduce((sum, o) => sum + o.votes, 0);
	return { options, valid, eligible: 1000, complete: true, runoff: false, quorum: null, ...more };
};

test('a mayor needs more than half of the votes, in the runoff the most', () => {
	expect(electedMayor(vote({ Max: 51, Erika: 49 }))).toBe('Max');
	expect(electedMayor(vote({ Max: 50, Erika: 50 }))).toBeNull();
	expect(electedMayor(vote({ Max: 40, Erika: 35, 'freie Zeile': 25 }))).toBeNull();
	expect(electedMayor(vote({ Max: 40, Erika: 35, Kim: 25 }, { runoff: true }))).toBe('Max');
	expect(electedMayor(vote({ Max: 50, Erika: 50 }, { runoff: true }))).toBeNull();
	expect(electedMayor(vote({ Max: 90 }, { complete: false }))).toBeNull();
	expect(electedMayor(vote({ 'freie Zeile': 60, Max: 40 }))).toBeNull();
});

test('a Bürgerentscheid needs a majority of at least 20 % of those entitled to vote', () => {
	expect(decisionOf(vote({ Ja: 200, Nein: 100 }))).toEqual({
		answer: 'Ja',
		quorum: 200,
		binding: true
	});
	expect(decisionOf(vote({ Ja: 199, Nein: 100 }))?.binding).toBe(false);
	expect(decisionOf(vote({ Ja: 200, Nein: 100 }, { quorum: 250 }))?.binding).toBe(false);
	expect(decisionOf(vote({ Ja: 200, Nein: 200 }))?.answer).toBe('Nein');
	expect(decisionOf(vote({ Ja: 2, Nein: 1 }, { eligible: null }))?.binding).toBeNull();
	expect(decisionOf(vote({ Ja: 200, Nein: 100 }, { complete: false }))).toBeNull();
	expect(decisionOf(vote({ 'Variante A': 200, 'Variante B': 100 }))).toBeNull();
});

const file = (counted: string, heading: string | null) => ({
	Komponente: {
		info: {
			hinweis: [counted],
			tabelle: {
				zeilen: [
					{ label: { labelKurz: 'Wahlberechtigte' }, zahl: '7.698' },
					{ label: { labelKurz: 'Wähler/innen' }, zahl: '3.726' },
					{ label: { labelKurz: 'ungültige Stimmen' }, zahl: '8' },
					{ label: { labelKurz: 'gültige Stimmen' }, zahl: '3.718' }
				]
			}
		},
		tabelle: {
			zeilen: [
				{ label: { labelKurz: 'Ja' }, zahl: '1.739', color: '#1821c7' },
				{ label: { labelKurz: 'Nein' }, zahl: '1.979' }
			]
		},
		gewaehlte_kandidaten: { title: heading }
	}
});

test('reading a result file', () => {
	expect(parseLocalVote(file('13 von 13 Ergebnissen', 'Sind Sie \n dafür?'), 9)).toEqual({
		question: 'Sind Sie dafür?',
		eligible: 7698,
		voters: 3726,
		invalid: 8,
		valid: 3718,
		options: [
			{ name: 'Ja', votes: 1739, color: '#1821c7' },
			{ name: 'Nein', votes: 1979, color: null }
		],
		complete: true
	});
	expect(parseLocalVote(file('3 von 13 Ergebnissen', null), 9)?.complete).toBe(false);
	// Over a mayor's result the heading says who was elected.
	expect(parseLocalVote(file('1 von 1 Ergebnissen', 'Gewählt ist: Max'), 7)?.question).toBeNull();
	expect(parseLocalVote({ Komponente: {} }, 7)).toBeNull();
	expect(parseLocalVote(null, 7)).toBeNull();
});

test("the runoff's own day", () => {
	expect(runoffDate('07.12.2025 / 21.12.2025')).toBe('2025-12-21');
	expect(runoffDate('07.12.2025')).toBeNull();
	expect(runoffDate('')).toBeNull();
});
