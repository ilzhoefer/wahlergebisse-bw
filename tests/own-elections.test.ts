/**
 * Which of several elections of one type and day count (src/lib/server/scraper/ownElections.ts).
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { electionsToImport } from '../src/lib/server/scraper/ownElections';

const pick = (type: number, ...names: string[]) =>
	electionsToImport(
		type,
		names.map((name) => ({ name }))
	).map((e) => e.name);

test('every Ortschaft counts, a trial run does not', () => {
	expect(pick(8, 'Ortschaftsratswahl A', 'Ortschaftsratswahl B TEST', 'Ortschaftsrat C')).toEqual([
		'Ortschaftsratswahl A',
		'Ortschaftsrat C'
	]);
	expect(pick(10, 'A - A', 'B - B')).toEqual(['A - A', 'B - B']);
});

test('otherwise one: the first round, no trial run, the lowest id', () => {
	expect(pick(7, 'Stichwahl', 'Bürgermeisterwahl')).toEqual(['Bürgermeisterwahl']);
	expect(pick(7, 'Bürgermeisterwahl', 'Neuwahl - Gemeinde')).toEqual(['Bürgermeisterwahl']);
	expect(pick(6, 'Test Gemeinderat', 'Gemeinderatswahl 2019')).toEqual(['Gemeinderatswahl 2019']);
	expect(pick(6, 'Gemeinderat', 'Gemeinderatswahl 2019')).toEqual(['Gemeinderat']);
	expect(pick(7, 'Neuwahl - Gemeinde')).toEqual(['Neuwahl - Gemeinde']);
});
