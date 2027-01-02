import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { crawlRun, electionResult, elections, localVote } from '#lib/server/db/schema.ts';
import { runCrawl } from '#lib/server/scraper/runCrawl.ts';
import {
	mergeProgressTick,
	createCityStatusTracker,
	maxParallelism,
	DEFAULT_PARALLEL,
	EMPTY_PROGRESS,
	type CityStatus,
	type CrawlLogEntry,
	type LogLevel,
	type ProgressState,
	type ProgressTick
} from '#lib/server/scraper/client.ts';
import { acquireTaskLock, releaseTaskLock } from '#lib/server/task-lock.ts';

export { maxParallelism };

export interface CrawlState {
	runId: number;
	date: string;
	electionType: number;
	status: 'running' | 'done' | 'error';
	log: CrawlLogEntry[];
	error: string | null;
	/** ISO timestamp; lets the client render/tick a "running for"/"completed in" duration. */
	startedAt: string;
	/** ISO timestamp once the run has ended. */
	finishedAt: string | null;
	progress: ProgressState;
	/** `rs -> CityStatus`, for the admin map view: the current step's while running (see
	 * `createCityStatusTracker`), the whole run's once it has ended (see `outcomes` below). */
	cityStatus: Record<number, CityStatus>;
	/** Set while this is one of several days crawled one after the other (see `startCrawlAllDates`);
	 * `status` stays 'running' until the last one has ended. */
	batch: { index: number; total: number; failed: string[] } | null;
}

interface CrawlRequest {
	date: string;
	electionTypeId: number;
	/** How many cities to process concurrently; clamped to [1, maxParallelism()] regardless of input. */
	parallel?: number;
	/** Deletes this election's previously fetched data before re-crawling — see `resetElectionData`. */
	fullRun?: boolean;
}

type StartResult = { started: true } | { started: false; reason: 'already_running' | 'no_dates' };

const MAX_LOG_LINES = 500;

/**
 * In-process singleton tracking the one crawl this server instance may be running, plus a tiny pub-sub
 * so `/admin/crawl/status` can stream live updates to any number of connected SSE clients. `crawl_run`
 * in Postgres is the durable record (survives restarts/tab closes) — this in-memory state is only for
 * pushing live progress while a crawl is actually running in this process.
 */
let current: CrawlState | null = null;
const subscribers = new Set<(state: CrawlState) => void>();

function notify() {
	if (!current) return;
	for (const subscriber of subscribers) subscriber(current);
}

export function getCurrentState(): CrawlState | null {
	return current;
}

export function subscribeToCrawl(callback: (state: CrawlState) => void): () => void {
	subscribers.add(callback);
	return () => subscribers.delete(callback);
}

/** Each Gemeinde's outcome once a run has ended: done if its results are stored, whichever step or
 * earlier run they came from, skipped if the run found none. */
async function outcomes(date: string, electionTypeId: number, visited: Set<number>) {
	const withResults = await db
		.selectDistinct({ rs: elections.rs })
		.from(elections)
		.where(
			and(
				eq(elections.date, date),
				eq(elections.electionType, electionTypeId),
				sql`exists (select 1 from ${electionResult} where ${electionResult.electionId} = ${elections.electionId} and ${electionResult.rs} = ${elections.rs})
					or exists (select 1 from ${localVote} where ${localVote.electionId} = ${elections.electionId} and ${localVote.rs} = ${elections.rs})`
			)
		);
	const status: Record<number, CityStatus> = {};
	for (const rs of visited) status[rs] = 'skipped';
	for (const { rs } of withResults) status[rs] = 'done';
	return status;
}

export function isCrawlRunning(): boolean {
	return current?.status === 'running';
}

/** Reason codes are translated client-side via paraglide messages, not localized here on the server. */
export async function startCrawl(params: CrawlRequest): Promise<StartResult> {
	if (!acquireTaskLock()) return { started: false, reason: 'already_running' };

	// If anything up to the background task throws, the lock must still be released, or every future
	// attempt would fail with "already_running" until the server restarts.
	let run: () => Promise<void>;
	try {
		run = await prepareRun(params, null);
	} catch (err) {
		releaseTaskLock();
		throw err;
	}
	// Fire-and-forget: the HTTP request that triggered this returns immediately, progress is polled via SSE.
	void run().finally(() => {
		releaseTaskLock();
		notify();
	});
	return { started: true };
}

/**
 * Crawls every known day of one election type, newest first, each as a run of its own (crawl_run) that
 * only visits the Gemeinden that voted then. For the types in LOCAL_VOTE_TYPES, which have hundreds of
 * days with one or two Gemeinden each. A day that fails doesn't stop the others.
 */
export async function startCrawlAllDates(
	params: Pick<CrawlRequest, 'electionTypeId' | 'parallel'>
): Promise<StartResult> {
	if (!acquireTaskLock()) return { started: false, reason: 'already_running' };

	const failed: string[] = [];
	let dates: string[];
	let first: () => Promise<void>;
	const prepare = (i: number) =>
		prepareRun({ ...params, date: dates[i] }, { index: i + 1, total: dates.length, failed });
	try {
		const rows = await db
			.selectDistinct({ date: elections.date })
			.from(elections)
			.where(and(eq(elections.electionType, params.electionTypeId), isNotNull(elections.date)))
			.orderBy(desc(elections.date));
		dates = rows.map((r) => r.date!);
		if (dates.length === 0) {
			releaseTaskLock();
			return { started: false, reason: 'no_dates' };
		}
		first = await prepare(0);
	} catch (err) {
		releaseTaskLock();
		throw err;
	}

	void (async () => {
		try {
			for (let i = 0; i < dates.length; i++) {
				await (i === 0 ? first : await prepare(i))();
			}
		} catch (err) {
			// The next run could not even be recorded: the database is gone, so are the remaining days.
			console.error('crawl of all dates stopped:', err);
			if (current) {
				current.status = 'error';
				current.error = err instanceof Error ? err.message : String(err);
			}
		} finally {
			releaseTaskLock();
			notify();
		}
	})();
	return { started: true };
}

/** Records a run and makes it the current one; the returned function does the crawl. That one never
 * throws: a failure ends up in the run's row and state. The caller holds the task lock. */
async function prepareRun(
	params: CrawlRequest,
	batch: CrawlState['batch']
): Promise<() => Promise<void>> {
	const parallel = Math.min(
		Math.max(1, Math.floor(params.parallel ?? DEFAULT_PARALLEL)),
		maxParallelism()
	);

	const [row] = await db
		.insert(crawlRun)
		.values({ electionType: params.electionTypeId, date: params.date, status: 'running' })
		.returning();
	const moreToCome = batch !== null && batch.index < batch.total;

	const cityStatusTracker = createCityStatusTracker();
	// The tracker starts over with every step; the whole run's outcome is worked out at the end, and
	// persisted so the map survives a reload.
	const visited = new Set<number>();
	current = {
		runId: row.id,
		date: params.date,
		electionType: params.electionTypeId,
		status: 'running',
		log: [],
		error: null,
		startedAt: row.startedAt.toISOString(),
		finishedAt: null,
		progress: EMPTY_PROGRESS,
		cityStatus: cityStatusTracker.status,
		batch
	};
	notify();

	const log = (message: string, progress?: ProgressTick, level: LogLevel = 'info') => {
		if (!current) return;
		// A pure progress tick (empty message — see pollingStations.ts/results.ts's per-station ticks)
		// updates only the structured progress, skipping the log array and the DB write so a large
		// city's hundreds of stations don't flood Postgres with one UPDATE per tick.
		if (message) {
			current.log.push({ t: new Date().toISOString(), level, text: message });
			if (current.log.length > MAX_LOG_LINES) current.log.shift();
			// Drizzle query builders are lazy thenables — they only actually execute once something calls
			// .then()/.catch()/is awaited. A bare `void db.update(...)` here would silently never run.
			db.update(crawlRun)
				.set({ log: current.log, currentStep: message })
				.where(eq(crawlRun.id, row.id))
				.catch(() => {});
		}
		if (progress) {
			current.progress = mergeProgressTick(current.progress, progress);
			cityStatusTracker.apply(progress);
			if (progress.level === 'city' && progress.rs !== undefined) visited.add(progress.rs);
		}
		notify();
	};

	return async () => {
		try {
			await runCrawl(
				db,
				{
					date: params.date,
					electionTypeId: params.electionTypeId,
					parallel,
					fullRun: params.fullRun ?? false,
					knownOnly: batch !== null
				},
				log
			);
			cityStatusTracker.finish();
			const runStatus = await outcomes(params.date, params.electionTypeId, visited);
			const finishedAt = new Date();
			if (current?.runId === row.id) {
				current.status = moreToCome ? 'running' : 'done';
				current.finishedAt = finishedAt.toISOString();
				current.cityStatus = runStatus;
			}
			await db
				.update(crawlRun)
				.set({ status: 'done', finishedAt, cityStatus: runStatus })
				.where(eq(crawlRun.id, row.id));
		} catch (err) {
			cityStatusTracker.finish();
			const runStatus = await outcomes(params.date, params.electionTypeId, visited).catch(
				() => ({})
			);
			const message = err instanceof Error ? err.message : String(err);
			const finishedAt = new Date();
			batch?.failed.push(params.date);
			if (current?.runId === row.id) {
				current.status = moreToCome ? 'running' : 'error';
				current.error = message;
				current.finishedAt = finishedAt.toISOString();
				current.cityStatus = runStatus;
			}
			await db
				.update(crawlRun)
				.set({ status: 'error', error: message, finishedAt, cityStatus: runStatus })
				.where(eq(crawlRun.id, row.id))
				// Often the database itself is what failed. Nothing awaits this function, so an error
				// from here would end the whole process.
				.catch((e) => console.error(`crawl ${row.id}: could not store that it failed:`, e));
		}
	};
}
