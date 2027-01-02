/**
 * The Ortschaft in the title of an Ortschaftsratswahl (src/lib/ortschaftName.ts). The patterns are
 * komm.one's.
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { ortschaftName } from '../src/lib/ortschaftName';

test('the place is found in front of or behind the dash', () => {
	const cases: [title: string, place: string][] = [
		['Ortschaftsratswahl Musterdorf 2024 - Musterdorf', 'Musterdorf'],
		['Ortschaftsrat Musterdorf 26.05.2019 - Stadt Musterstadt', 'Musterdorf'],
		['Wahl des Ortschaftsrates der Ortschaft Musterdorf - Ortschaft XY', 'Musterdorf'],
		['Ortschatsratswahl 2019 - Musterdorf - Ortschaft Musterdorf', 'Musterdorf'],
		['Kommunalwahl 2019- Ortschaftsrat Musterdorf - Musterdorf', 'Musterdorf'],
		['Ortschaftsratswahl Musterdorf am 09.06.2024 - Musterdorf', 'Musterdorf'],
		['Ortschaftsrat Musterdorf, Wahl 2024 - Musterdorf', 'Musterdorf'],
		['Ortschaftsratswahl 2024 (Musterdorf) - Musterdorf', 'Musterdorf'],
		['Musterdorf - Ortschaftsrat Musterdorf', 'Musterdorf'],
		['Ortschaft Musterdorf in Musterstadt - Musterdorf', 'Musterdorf'],
		['Ortschaftsratswahl Musterdorf im Tal - Musterdorf im Tal', 'Musterdorf im Tal'],
		['OR-Wahl Mu.-Ha. - Musterdorf-Musterhausen', 'Musterdorf-Musterhausen'],
		['OR-Wahl Mu/Ha 9.6.2024 - Musterdorf/Musterhausen', 'Musterdorf/Musterhausen'],
		['Ortschaftsratswahl - 001-01 Musterdorf', 'Musterdorf'],
		['Ortschaftsratswahl 2024 - Ortsteil Musterdorf', 'Musterdorf'],
		['Ortschaftsratswahl - Stadt Musterstadt', 'Musterstadt'],
		['Ortschaftsratswahl', 'Musterstadt']
	];
	for (const [title, place] of cases)
		expect([title, ortschaftName(title, 'Musterstadt, Stadt')]).toEqual([title, place]);
});
