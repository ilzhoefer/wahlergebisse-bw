/**
 * In-memory memo for the map's read queries. Election results only change when a crawl writes new
 * data, yet every hover/click/Stimme switch re-ran the same queries — so results are kept until the
 * next crawl finishes (see task-lock.ts, which calls `beginDataChange` and `clearQueryCache`).
 *
 * Stores the promise itself, so concurrent identical requests share one DB round trip; a rejected
 * promise is dropped so a transient DB error isn't cached.
 *
 * While a crawl runs, its steps replace the data one after the other, so an answer from then is only
 * kept for a few seconds: long enough to spare the database on election night, short enough not to show
 * an intermediate state until the crawl ends.
 */
// ponytail: FIFO eviction, per-process; swap for a real LRU / shared cache if memory or multi-instance
// deployments ever matter.
const MAX_ENTRIES = 1000;
/** Of all kept answers together, measured as JSON: a few statewide ones take more than 2 MB each. */
const MAX_CHARS = 64 * 1024 * 1024;
const KEEP_DURING_CHANGE_MS = 10_000;

interface Entry {
	promise: Promise<unknown>;
	chars: number;
	/** Timestamp from which the answer is no longer used; null = until the next `clearQueryCache`. */
	expires: number | null;
}
const cache = new Map<string, Entry>();
let chars = 0;
let changing = false;

function drop(key: string, entry: Entry) {
	// The key may belong to a newer entry by now: this one's load can outlive a `clearQueryCache`.
	if (cache.get(key) !== entry) return;
	cache.delete(key);
	chars -= entry.chars;
}

function evict() {
	for (const [key, entry] of cache) {
		if (cache.size <= MAX_ENTRIES && chars <= MAX_CHARS) return;
		drop(key, entry);
	}
}

export function memo<T>(name: string, args: unknown, load: () => Promise<T>): Promise<T> {
	const key = `${name}:${JSON.stringify(args)}`;
	const hit = cache.get(key);
	if (hit && (hit.expires === null || Date.now() < hit.expires)) return hit.promise as Promise<T>;
	if (hit) drop(key, hit);
	const promise = load();
	const entry: Entry = { promise, chars: 0, expires: null };
	const startedDuringChange = changing;
	cache.set(key, entry);
	evict();
	promise
		.then((value) => {
			if (cache.get(key) !== entry) return;
			if (startedDuringChange || changing) entry.expires = Date.now() + KEEP_DURING_CHANGE_MS;
			entry.chars = JSON.stringify(value)?.length ?? 0;
			chars += entry.chars;
			evict();
		})
		.catch(() => drop(key, entry));
	return promise;
}

/** From now on the data is being rewritten, until `clearQueryCache`. */
export function beginDataChange() {
	changing = true;
}

export function clearQueryCache() {
	changing = false;
	cache.clear();
	chars = 0;
}
