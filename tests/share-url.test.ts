/**
 * Self-check for src/lib/map/shareUrl.ts.
 * Run with: bun run test
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import {
	levelOfRs,
	readLocalVoteParams,
	readShareParams,
	writeLocalVoteParams,
	writeShareParams
} from '../src/lib/map/shareUrl';

test('share-url', async () => {
	const full = {
		wahl: 2,
		datum: '2025-02-23',
		stimme: '1',
		modus: 'Hochburg',
		partei: 'SPD',
		gebiet: 81110000000,
		wb: '012-04'
	} as const;
	// Round trip.
	assert.deepEqual(readShareParams(new URLSearchParams(writeShareParams(full))), full);
	// A Wahlbezirk outside Stuttgart (komm.one key, since 2026).
	const heidelberg = { wahl: 3, datum: '2026-03-08', gebiet: 82210000000, wb: '08221000-001.01' };
	assert.deepEqual(readShareParams(new URLSearchParams(writeShareParams(heidelberg))), heidelberg);
	// Ebene and a focused region together (the Ebene stays the map's base grain while drilling).
	const ebeneAndGebiet = { wahl: 6, ebene: 'Gemeinde', gebiet: 81275009076 } as const;
	assert.deepEqual(
		readShareParams(new URLSearchParams(writeShareParams(ebeneAndGebiet))),
		ebeneAndGebiet
	);
	// Default mode is omitted from the URL.
	assert.equal(writeShareParams({ wahl: 1, modus: 'Stärkste Partei' }), 'wahl=1');
	// Stimmensplitting round trip.
	assert.equal(
		writeShareParams({ wahl: 2, modus: 'Stimmensplitting', partei: 'CDU' }),
		'wahl=2&modus=splitting&partei=CDU'
	);
	assert.equal(readShareParams(new URLSearchParams('modus=splitting')).modus, 'Stimmensplitting');
	// Veränderung with its comparison date.
	assert.equal(
		writeShareParams({
			wahl: 2,
			datum: '2025-02-23',
			vergleich: '2021-09-26',
			modus: 'Veränderung'
		}),
		'wahl=2&datum=2025-02-23&vergleich=2021-09-26&modus=veraenderung'
	);
	assert.deepEqual(
		readShareParams(new URLSearchParams('modus=veraenderung&vergleich=2021-09-26&partei=CDU')),
		{ modus: 'Veränderung', vergleich: '2021-09-26', partei: 'CDU' }
	);
	// Absolute vote counts in the panel.
	assert.equal(writeShareParams({ wahl: 2, werte: 'absolut' }), 'wahl=2&werte=absolut');
	assert.equal(readShareParams(new URLSearchParams('werte=absolut')).werte, 'absolut');
	assert.equal(readShareParams(new URLSearchParams('werte=xyz')).werte, undefined);
	// Dot map.
	assert.equal(writeShareParams({ wahl: 2, modus: 'Punkte' }), 'wahl=2&modus=punkte');
	assert.equal(readShareParams(new URLSearchParams('modus=punkte')).modus, 'Punkte');
	// Postal against in-person votes.
	assert.equal(
		writeShareParams({ wahl: 2, modus: 'Briefwahl', partei: 'SPD' }),
		'wahl=2&modus=briefwahl&partei=SPD'
	);
	assert.equal(readShareParams(new URLSearchParams('modus=briefwahl')).modus, 'Briefwahl');
	// What is open besides the focused region: further regions, a list's candidates, the small lists.
	const open = {
		wahl: 6,
		gebiet: 81150000000,
		offen: [81175005026, 82000000000],
		liste: 'Volt/ÖDP',
		sonstige: true
	} as const;
	assert.deepEqual(
		readShareParams(new URLSearchParams(writeShareParams({ ...open, offen: [...open.offen] }))),
		open
	);
	assert.equal(writeShareParams({ wahl: 6, offen: [] }), 'wahl=6');
	assert.deepEqual(
		readShareParams(new URLSearchParams('offen=abc-123-82000000000-')).offen,
		[82000000000]
	);
	// The place shown next to the Wahlkreise.
	const wahlkreise = { ebene: 'Wahlkreis', gebiet: 81150003003, wk: '260' } as const;
	assert.deepEqual(readShareParams(new URLSearchParams(writeShareParams(wahlkreise))), wahlkreise);
	// Embed mode.
	assert.equal(writeShareParams({ wahl: 2, embed: true }), 'wahl=2&embed=1');
	assert.equal(readShareParams(new URLSearchParams('embed=1')).embed, true);
	assert.equal(readShareParams(new URLSearchParams('embed=0')).embed, undefined);
	// Garbage is dropped, not thrown on.
	assert.deepEqual(
		readShareParams(
			new URLSearchParams(
				'wahl=abc&datum=2025&vergleich=2021&stimme=x&modus=foo&ebene=Land&gebiet=123&wb=x&wk=a&offen=1&sonstige=0'
			)
		),
		{}
	);
	// rs → level.
	assert.equal(levelOfRs(81000000000), 'Regierungsbezirk');
	assert.equal(levelOfRs(81150000000), 'Kreis');
	assert.equal(levelOfRs(81110000000), 'Gemeinde'); // Stuttgart: kreisfreie Stadt
	assert.equal(levelOfRs(81155004012), 'Gemeinde');
	assert.equal(levelOfRs(91150000000), null);
	console.log('shareUrl ok');
});

test('the address of the map of Bürgermeisterwahlen and Bürgerentscheide', () => {
	for (const state of [
		{ art: 'buergerentscheid', karte: 'beteiligung', gebiet: 81150003003 },
		{ art: 'buergermeister', karte: 'ergebnis' }
	] as const)
		assert.deepEqual(readLocalVoteParams(new URLSearchParams(writeLocalVoteParams(state))), state);
	// Nonsense, and a Kreis, which has no such vote.
	assert.deepEqual(
		readLocalVoteParams(new URLSearchParams('art=toString&karte=x&gebiet=81150000000')),
		{ art: 'buergermeister', karte: 'ergebnis' }
	);
});
