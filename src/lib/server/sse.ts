/**
 * Server-sent events for a state that is always sent whole (the admin page's progress streams).
 *
 * A reader that stalls (a sleeping laptop, a slow line) must not make the server queue a full state
 * per progress tick. So while its queue is full nothing is added, and once it reads again it gets the
 * state of that moment, which makes up for everything skipped, the final state included.
 */
export function stateStream<T>(
	getState: () => T,
	subscribe: (onChange: () => void) => () => void,
	signal: AbortSignal
): Response {
	const encoder = new TextEncoder();
	let skipped = false;
	let stop = () => {};

	const send = (controller: ReadableStreamDefaultController<Uint8Array>) => {
		skipped = (controller.desiredSize ?? 0) <= 0;
		if (!skipped) controller.enqueue(encoder.encode(`data: ${JSON.stringify(getState())}\n\n`));
	};

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			send(controller);
			const unsubscribe = subscribe(() => send(controller));
			const keepAlive = setInterval(() => {
				if ((controller.desiredSize ?? 0) > 0) controller.enqueue(encoder.encode(': ping\n\n'));
			}, 15000);
			const onAbort = () => {
				stop();
				controller.close();
			};
			stop = () => {
				clearInterval(keepAlive);
				unsubscribe();
				signal.removeEventListener('abort', onAbort);
			};
			signal.addEventListener('abort', onAbort);
		},
		// Called when the queue has room again.
		pull(controller) {
			if (skipped) send(controller);
		},
		cancel() {
			stop();
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive'
		}
	});
}
