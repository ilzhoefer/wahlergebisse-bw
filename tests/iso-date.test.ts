/** isIsoDate (src/lib/isoDate.ts). Run with: bun run test */
import { expect, test } from 'bun:test';
import { isIsoDate } from '../src/lib/isoDate';

test('real days only', () => {
	for (const ok of ['2024-06-09', '2024-02-29', '1999-12-31']) expect(isIsoDate(ok)).toBe(true);
	for (const bad of [
		'2025-02-31',
		'2025-02-29',
		'2025-13-01',
		'2025-00-10',
		'2025-04-00',
		'0000-01-01',
		'2025-1-1',
		'2025-01-01T00:00',
		''
	])
		expect([bad, isIsoDate(bad)]).toEqual([bad, false]);
});
