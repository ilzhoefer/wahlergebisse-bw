/** withExportSlot (src/lib/server/csv-export/exportSlot.ts). Run with: bun run test */
import { expect, test } from 'bun:test';
import { withExportSlot } from '../src/lib/server/csv-export/exportSlot';

const STALLED_MS = 50;
const chunk = new Uint8Array(200_000).map((_, i) => i % 251);

/** An export of `chunks` chunks, each of which takes `loadMs` to query. */
function start(chunks = 3, loadMs = 0) {
	const source = { cancelled: false };
	const response = withExportSlot(
		() =>
			new Response(
				new ReadableStream<Uint8Array>({
					async pull(controller) {
						await Bun.sleep(loadMs);
						if (chunks-- > 0) controller.enqueue(chunk);
						else controller.close();
					},
					cancel() {
						source.cancelled = true;
					}
				})
			),
		STALLED_MS
	);
	return { response, source };
}

/** Takes every slot, so each test also proves that the one before gave its slots back. */
function fill() {
	const exports = [start(), start(), start()];
	for (const e of exports) expect(e.response).not.toBeNull();
	expect(start().response).toBeNull();
	return exports;
}

test('a finished or cancelled download frees its slot, with every byte sent', async () => {
	const [a, b, c] = fill();
	const bytes = new Uint8Array(await a.response!.arrayBuffer());
	expect(Buffer.compare(bytes, Buffer.concat([chunk, chunk, chunk]))).toBe(0);
	await b.response!.body!.cancel();
	expect(b.source.cancelled).toBe(true);
	await c.response!.body!.cancel();
});

test('stalled downloads are given up', async () => {
	const exports = fill();
	await Bun.sleep(STALLED_MS * 2);
	for (const e of exports) {
		expect(e.source.cancelled).toBe(true);
		expect(e.response!.arrayBuffer()).rejects.toThrow('stopped reading');
	}
	for (const e of fill()) await e.response!.body!.cancel();
});

test('neither a slow client nor a slow query counts as stalled', async () => {
	// One big chunk, read piece by piece for longer than the limit.
	const reader = start(1).response!.body!.getReader();
	let size = 0;
	for (let r = await reader.read(); !r.done; r = await reader.read()) {
		size += r.value.length;
		await Bun.sleep(STALLED_MS * 0.6);
	}
	expect(size).toBe(chunk.length);
	const slow = start(1, STALLED_MS * 2);
	expect((await slow.response!.arrayBuffer()).byteLength).toBe(chunk.length);
});
