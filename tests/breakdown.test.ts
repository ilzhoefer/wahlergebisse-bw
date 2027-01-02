// Self-check for the Land-wide sum in src/lib/map/breakdown.ts. Run with: bun run test
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import {
	counterparts,
	isSameParty,
	partyRow,
	sumBreakdowns,
	toRows
} from '../src/lib/map/breakdown';

test('breakdown', async () => {
	const row = (partyName: string, voteCount: number) => ({
		partyName,
		color: null,
		voteCount,
		votePercent: null,
		seats: null,
		candidate: null
	});

	// Shares come from summed votes and turnout is weighted by eligible voters, not averaged.
	const land = sumBreakdowns([
		{ key: 'a', turnout: 50, eligible: 100, seatTotal: null, rows: [row('A', 30), row('B', 10)] },
		{ key: 'b', turnout: 80, eligible: 300, seatTotal: null, rows: [row('B', 60)] }
	]);
	assert.equal(land.turnout, 72.5);
	assert.equal(land.eligible, 400);
	assert.deepEqual(
		land.rows.map((r) => [r.partyName, r.voteCount, r.votePercent]),
		[
			['B', 70, 70],
			['A', 30, 30]
		]
	);

	// Bars scale to the largest share; the label uses German decimals.
	const rows = toRows(land, 1);
	assert.equal(rows.length, 1);
	assert.equal(rows[0].widthPercent, 100);
	assert.equal(rows[0].pct, '70,0 %');

	console.log('breakdown ok');
});

test('the same party under another name', () => {
	const [VOLT, OEDP, LOCAL] = [18, 8, 90];
	const area = (...rows: [name: string, families: number[], percent: number][]) => ({
		key: 'a',
		turnout: null,
		eligible: null,
		seatTotal: null,
		rows: rows.map(([partyName, families, votePercent]) => ({
			partyName,
			families,
			color: null,
			votePercent,
			voteCount: votePercent * 10,
			seats: null
		}))
	});
	const before = area(['Volt', [VOLT], 3], ['ÖDP', [OEDP], 2], ['Liste A', [LOCAL], 9]);
	const now = area(['Volt/ÖDP', [VOLT, OEDP], 6], ['Liste A', [LOCAL], 8], ['Liste B', [LOCAL], 4]);

	// What the map colours by: everything that counts for the family.
	assert.equal(partyRow(now, 'Volt', VOLT)?.votePercent, 6);
	assert.equal(partyRow(now, 'Wählervereinigungen', LOCAL)?.votePercent, 12);
	assert.equal(partyRow(now, 'Wählervereinigungen', LOCAL)?.voteCount, 120);
	assert.equal(partyRow(now, 'CDU', 1), undefined);
	assert.equal(partyRow(before, 'Volt', undefined)?.votePercent, 3);

	// A joint list's partners then and now; local lists only by their own name.
	const names = (...args: Parameters<typeof counterparts>) =>
		counterparts(...args).map((r) => r.partyName);
	assert.deepEqual(names(before, now.rows[0]), ['Volt', 'ÖDP']);
	assert.deepEqual(names(now, before.rows[0]), ['Volt/ÖDP']);
	assert.deepEqual(names(before, now.rows[1]), ['Liste A']);
	assert.deepEqual(names(before, now.rows[2]), []);

	assert.ok(isSameParty(before.rows[0], now.rows[0]));
	assert.ok(!isSameParty(before.rows[2], now.rows[0]));
});
