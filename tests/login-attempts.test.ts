/** Limits on password guesses (src/lib/server/auth/attempts.ts). Run with: bun run test */
import { expect, test } from 'bun:test';
import { createAttemptLimit, createQueue } from '../src/lib/server/auth/attempts';

test('attempts per address, until the window ends', () => {
	const limit = createAttemptLimit(3, 1000);
	expect([1, 2, 3, 4].map(() => limit.begin('a', 0))).toEqual([true, true, true, false]);
	expect(limit.begin('b', 0)).toBe(true);
	expect(limit.begin('a', 999)).toBe(false);
	expect(limit.begin('a', 1000)).toBe(true);
});

test('a right password and an unchecked one do not count', () => {
	const limit = createAttemptLimit(2, 1000);
	for (let i = 0; i < 5; i++) {
		expect(limit.begin('a', 0)).toBe(true);
		limit.refund('a');
	}
	limit.begin('a', 0);
	limit.begin('a', 0);
	expect(limit.begin('a', 0)).toBe(false);
	limit.clear('a');
	expect(limit.begin('a', 0)).toBe(true);
});

test('the queue runs one job at a time, refuses the surplus and survives a failure', async () => {
	const enqueue = createQueue(3);
	let running = 0;
	let most = 0;
	const job = async () => {
		most = Math.max(most, ++running);
		await Bun.sleep(1);
		running--;
		return 'done';
	};
	const failing = enqueue(() => Promise.reject(new Error('broken')))!;
	const jobs = [enqueue(job), enqueue(job)];
	expect(enqueue(job)).toBeNull();
	expect(failing).rejects.toThrow('broken');
	expect(await Promise.all(jobs)).toEqual(['done', 'done']);
	expect(most).toBe(1);
	expect(await enqueue(job)).toBe('done');
});
