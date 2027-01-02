/** An export holds several large queries open while it streams; a handful at once is plenty for one
 * server, and more would starve the map's queries on the same database pool. */
// ponytail: per-process counter (single instance, see CLAUDE.md); a shared limiter if that changes.
const MAX_ACTIVE_EXPORTS = 3;
let activeExports = 0;

/** A download from which the client takes nothing for this long is given up. */
const STALLED_MS = 2 * 60 * 1000;
/** Handed on in pieces of this size: a batch of Gemeinden can be many MB, and a slow but working
 * connection must show progress within STALLED_MS. */
const PIECE_BYTES = 64 * 1024;

/**
 * Runs `start` if an export slot is free and keeps the slot until its response body has been fully
 * sent, failed, been cancelled by the client or stalled. Returns null when all slots are taken.
 */
export function withExportSlot(start: () => Response, stalledMs = STALLED_MS): Response | null {
	if (activeExports >= MAX_ACTIVE_EXPORTS) return null;
	activeExports++;
	let stalled: ReturnType<typeof setTimeout> | undefined;
	let released = false;
	const release = () => {
		clearTimeout(stalled);
		if (!released) activeExports--;
		released = true;
	};
	let response: Response;
	try {
		response = start();
	} catch (err) {
		release();
		throw err;
	}
	if (!response.body) {
		release();
		return response;
	}
	const reader = response.body.getReader();
	let rest = new Uint8Array(0);
	const body = new ReadableStream<Uint8Array>({
		// Called when the client has taken the previous piece. The clock only runs between two calls, so
		// a slow query is not mistaken for a stalled client.
		async pull(controller) {
			clearTimeout(stalled);
			try {
				while (rest.length === 0) {
					const { done, value } = await reader.read();
					if (done) {
						release();
						controller.close();
						return;
					}
					rest = value;
				}
				controller.enqueue(rest.subarray(0, PIECE_BYTES));
				rest = rest.subarray(PIECE_BYTES);
			} catch (err) {
				release();
				controller.error(err);
				return;
			}
			stalled = setTimeout(() => {
				release();
				const reason = new Error('Export given up: the client stopped reading');
				controller.error(reason);
				reader.cancel(reason).catch(() => {});
			}, stalledMs);
		},
		cancel(reason) {
			release();
			return reader.cancel(reason);
		}
	});
	return new Response(body, { status: response.status, headers: response.headers });
}
