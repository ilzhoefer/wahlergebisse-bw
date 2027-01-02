/**
 * Self-check for the name rules in src/lib/server/map/queries.ts.
 * Run with: bun run test
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { nameKey, samePerson } from '../src/lib/server/map/queries';

test('nameKey', () => {
	assert.equal(nameKey('Mustermann, Max'), nameKey('Dr. Max Mustermann'));
	assert.equal(nameKey('Max M. Mustermann'), nameKey('Max Mustermann'));
	// Father and son
	assert.notEqual(nameKey('Max Mustermann sen.'), nameKey('Max Mustermann jun.'));
	assert.notEqual(nameKey('Max Mustermann'), nameKey('Max Mustermann jun.'));
	assert.equal(nameKey('Mustermann jun., Max'), nameKey('Max Mustermann jun'));
});

test('samePerson', () => {
	const same = (mandate: string, ballot: string) =>
		assert.ok(samePerson(mandate, ballot), `${mandate} = ${ballot}`);
	const different = (mandate: string, ballot: string) =>
		assert.ok(!samePerson(mandate, ballot), `${mandate} ≠ ${ballot}`);
	same('Max Mustermann', 'Max Mustermann');
	same('Dr. Max Mustermann', 'Max Moritz Mustermann'); // the files keep the first given name
	same('Max Mustermann', 'Dr. Max Mustermann jun.');
	same('Max-Moritz Mustermann', 'Max Mustermann'); // the ballot left out half of it
	same('Erika Muster-Mustermann', 'Erika Muster-Mustermann');
	different('Max Mustermann', 'Erika Mustermann');
	different('Max Mustermann', 'Max Musterfrau');
	different('Max Mustermann', 'Maximilian Mustermann');
	different('Max Mustermann sen.', 'Max Mustermann jun.');
	different('Max Mustermann', 'Mustermann'); // a surname alone is nobody in particular
	different('Mustermann', 'Max Mustermann');
});
