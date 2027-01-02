/**
 * The memo of the read queries (src/lib/server/queryCache.ts), above all what it keeps during a crawl.
 * Run with: bun run test
 */
import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { beginDataChange, clearQueryCache, memo } from '../src/lib/server/queryCache';

afterEach(() => {
	setSystemTime();
	clearQueryCache();
});

/** A query whose answer is given by hand, and how often it was asked. */
function source<T>() {
	const pending: ((value: T) => void)[] = [];
	return { pending, load: () => new Promise<T>((resolve) => pending.push(resolve)) };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test('an answer is kept until the next crawl has ended', async () => {
	let asked = 0;
	const load = async () => ++asked;
	expect(await memo('a', 1, load)).toBe(1);
	expect(await memo('a', 1, load)).toBe(1);
	beginDataChange();
	expect(await memo('a', 1, load)).toBe(1);
	clearQueryCache();
	expect(await memo('a', 1, load)).toBe(2);
});

test('an answer from during a crawl is shared, but only kept for seconds', async () => {
	beginDataChange();
	const { pending, load } = source<string>();
	const both = [memo('a', 1, load), memo('a', 1, load)];
	expect(pending).toHaveLength(1);
	pending[0]('half');
	expect(await Promise.all(both)).toEqual(['half', 'half']);
	await settled();
	expect(await memo('a', 1, load)).toBe('half');
	setSystemTime(new Date(Date.now() + 11_000));
	const later = memo('a', 1, load);
	expect(pending).toHaveLength(2);
	pending[1]('whole');
	expect(await later).toBe('whole');
});

test('an answer that took longer than the crawl does not replace a newer one', async () => {
	const { pending, load } = source<string>();
	beginDataChange();
	const old = memo('a', 1, load);
	clearQueryCache();
	const fresh = memo('a', 1, load);
	pending[1]('new');
	await fresh;
	pending[0]('old');
	expect(await old).toBe('old');
	await settled();
	expect(await memo('a', 1, load)).toBe('new');
});

test('large answers push out the oldest', async () => {
	const large = 'x'.repeat(20 * 1024 * 1024);
	const asked: string[] = [];
	const ask = async (name: string) => {
		await memo(name, null, async () => {
			asked.push(name);
			return large;
		});
		await settled();
	};
	for (const name of ['a', 'b', 'c', 'd']) await ask(name);
	await ask('d');
	await ask('a');
	expect(asked).toEqual(['a', 'b', 'c', 'd', 'a']);
});
