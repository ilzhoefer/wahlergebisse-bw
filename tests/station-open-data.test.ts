/**
 * Reading a Gemeinde's open-data CSV of Wahlbezirke (src/lib/server/scraper/stationOpenData.ts).
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { parseOpenDataCsv } from '../src/lib/server/scraper/kreisOpenData';
import { readStationCsv } from '../src/lib/server/scraper/stationOpenData';

// Ballot number 2 doesn't stand. B-01 is postal, 03 isn't counted yet, the votes of 04 don't add up.
const csv = (unused: string) =>
	parseOpenDataCsv(
		[
			'gebiet-nr;gebiet-name;A;B;C;D;D1;D2;D3;D10',
			`01;01 Rathaus;100;60;2;58;30;${unused};20;8`,
			`02;02 Schule;90;50;0;50;25;${unused};15;10`,
			`B-01;B-01 Brief;;40;1;39;9;${unused};10;20`,
			`03;03 Halle;80;0;0;0;0;${unused};0;0`,
			`04;04 Bauhof;80;50;0;50;10;${unused};10;10`
		].join('\r\n')
	);
const known = (votes: [number, number][], voters = 60) => [
	{ name: '01 Rathaus', voters, validBallots: 58, votes: new Map(votes) }
];
const right: [number, number][] = [
	[1, 30],
	[2, 20],
	[3, 8]
];

test('pairs the parties with the columns in use, whether unused ones are empty or 0', () => {
	for (const unused of ['', '0']) {
		const read = readStationCsv(csv(unused), 0, [3, 1, 2], known(right), ['02 Schule', 'B-01']);
		expect(read).toEqual([
			{
				name: '02 Schule',
				votesEligible: 90,
				voters: 50,
				invalidBallots: 0,
				validBallots: 50,
				votes: new Map([
					[1, 25],
					[2, 15],
					[3, 10]
				])
			},
			{
				name: 'B-01',
				votesEligible: null,
				voters: 40,
				invalidBallots: 1,
				validBallots: 39,
				votes: new Map([
					[1, 9],
					[2, 10],
					[3, 20]
				])
			}
		]);
	}
});

test('leaves out what is unknown, not counted or does not add up', () => {
	const wanted = ['03 Halle', '04 Bauhof', '05 Nirgends'];
	expect(readStationCsv(csv(''), 0, [1, 2, 3], known(right), wanted)).toEqual([]);
});

test('is not trusted unless it confirms the known results', () => {
	const swapped: [number, number][] = [
		[1, 20],
		[2, 30],
		[3, 8]
	];
	const read = (k: ReturnType<typeof known>, ids = [1, 2, 3], votetype = 0) =>
		readStationCsv(csv(''), votetype, ids, k, ['02 Schule']);
	expect(read(known(swapped))).toBeNull();
	expect(read(known(right, 61))).toBeNull();
	expect(read([])).toBeNull();
	expect(read(known(right), [1, 2])).toBeNull(); // another number of parties
	expect(read(known(right), [1, 2, 3], 1)).toBeNull(); // no second votes in it
	expect(read([...known(right), { ...known(right)[0], name: '05 Nirgends' }])).toBeNull();
});
