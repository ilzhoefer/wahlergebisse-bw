/** stateStream (src/lib/server/sse.ts): the admin page's progress streams. Run with: bun run test */
import { expect, test } from 'bun:test';
import { stateStream } from '../src/lib/server/sse';

function setup() {
	let state = 0;
	const listeners = new Set<() => void>();
	const abort = new AbortController();
	const response = stateStream(
		() => state,
		(onChange) => {
			listeners.add(onChange);
			return () => listeners.delete(onChange);
		},
		abort.signal
	);
	const reader = response.body!.getReader();
	return {
		listeners,
		abort,
		reader,
		set(n: number) {
			state = n;
			for (const l of listeners) l();
		},
		next: async () => new TextDecoder().decode((await reader.read()).value)
	};
}

test('a reader that keeps up gets every state', async () => {
	const s = setup();
	expect(await s.next()).toBe('data: 0\n\n');
	for (const n of [1, 2, 3]) {
		const next = s.next();
		s.set(n);
		expect(await next).toBe(`data: ${n}\n\n`);
	}
	await s.reader.cancel();
});

test('a stalled reader gets the last state afterwards, not everything in between', async () => {
	const s = setup();
	for (let n = 1; n <= 1000; n++) s.set(n);
	expect(await s.next()).toBe('data: 0\n\n');
	expect(await s.next()).toBe('data: 1000\n\n');
	// Nothing else is queued: the next message is the next change.
	const next = s.next();
	s.set(1001);
	expect(await next).toBe('data: 1001\n\n');
	await s.reader.cancel();
});

test('a reader that leaves is forgotten', async () => {
	const cancelled = setup();
	await cancelled.reader.cancel();
	expect(cancelled.listeners.size).toBe(0);
	cancelled.abort.abort();

	const aborted = setup();
	aborted.abort.abort();
	expect(aborted.listeners.size).toBe(0);
	await aborted.next();
	expect((await aborted.reader.read()).done).toBe(true);
});
