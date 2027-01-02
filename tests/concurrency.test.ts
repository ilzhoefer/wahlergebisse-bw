/**
 * The crawler's worker pool (src/lib/server/scraper/client.ts).
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import { runWithConcurrency } from '../src/lib/server/scraper/client';

test('after a failure nothing new starts, and nothing is still running when it is reported', async () => {
	const ended: number[] = [];
	const run = runWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
		if (n === 1) throw new Error('first');
		await new Promise((resolve) => setTimeout(resolve, 20));
		ended.push(n);
	});
	await expect(run).rejects.toThrow('first');
	expect(ended).toEqual([2]);
	await new Promise((resolve) => setTimeout(resolve, 60));
	expect(ended).toEqual([2]);
});
