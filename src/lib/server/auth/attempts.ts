/** Limits on password guesses, see admin/login/+page.server.ts. */
// ponytail: per process, resets on restart; fine for a single instance.

/** At most `max` attempts per key and window. */
export function createAttemptLimit(max: number, windowMs: number) {
	const attempts = new Map<string, { count: number; resetAt: number }>();
	return {
		/** Counts an attempt; false if the key has none left. Call it before the first `await`, or
		 * parallel requests all see the count from before any of them. */
		begin(key: string, now = Date.now()): boolean {
			for (const [k, entry] of attempts) if (entry.resetAt <= now) attempts.delete(k);
			const entry = attempts.get(key);
			if (!entry) attempts.set(key, { count: 1, resetAt: now + windowMs });
			else if (entry.count >= max) return false;
			else entry.count += 1;
			return true;
		},
		/** Takes back an attempt whose password was never looked at. */
		refund(key: string) {
			const entry = attempts.get(key);
			if (entry && --entry.count <= 0) attempts.delete(key);
		},
		/** The password was right: forget the key's attempts. */
		clear(key: string) {
			attempts.delete(key);
		}
	};
}

/** Runs one job after the other; returns null instead of a promise if `maxPending` are not done yet. */
export function createQueue(maxPending: number) {
	let last: Promise<unknown> = Promise.resolve();
	let pending = 0;
	return <T>(job: () => Promise<T>): Promise<T> | null => {
		if (pending >= maxPending) return null;
		pending++;
		const result = last.then(job).finally(() => pending--);
		last = result.catch(() => {});
		return result;
	};
}
