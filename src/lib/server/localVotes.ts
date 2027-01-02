/** Bürgermeisterwahlen and Bürgerentscheide for the pages and the export, from `local_vote`. */
import { eq, sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { cities, localVote } from '#lib/server/db/schema.ts';
import { memo } from '#lib/server/queryCache.ts';
import { shortCityName } from '#lib/server/map/shareMeta.ts';
import { BUERGERENTSCHEID } from '#lib/electionTypeId.ts';
import { decisionOf, electedMayor, newestFirst, turnoutOf } from '#lib/localVote.ts';

type Db = typeof DbType;
export type LocalVote = typeof localVote.$inferSelect;

/** Everything of one type, or of one Gemeinde, newest first. */
async function load(db: Db, where: { type: number } | { rs: number }): Promise<LocalVote[]> {
	const rows = await db
		.select()
		.from(localVote)
		.where('rs' in where ? eq(localVote.rs, where.rs) : eq(localVote.electionType, where.type));
	return rows.sort(newestFirst);
}

export const getGemeindeLocalVotes = (db: Db, rs: number): Promise<LocalVote[]> =>
	memo('gemeindeLocalVotes', rs, () => load(db, { rs }));

/** The latest vote of one Gemeinde, as the map colours it. */
export interface LatestLocalVote {
	rs: number;
	city: string;
	date: string;
	runoff: boolean;
	complete: boolean;
	question: string | null;
	/** In %. */
	turnout: number | null;
	/** The elected mayor, or the answer that won. */
	winner: string | null;
	/** Its share of the valid votes in %. */
	share: number | null;
	/** Bürgerentscheid: whether the quorum was reached. */
	binding: boolean | null;
}

/** One entry per Gemeinde, the newest votes first. */
export function getLatestLocalVotes(db: Db, type: number): Promise<LatestLocalVote[]> {
	return memo('latestLocalVotes', type, async () => {
		const [votes, names] = await Promise.all([
			load(db, { type }),
			db.select({ rs: cities.rs, name: cities.name }).from(cities)
		]);
		const nameOf = new Map(names.map((c) => [c.rs, shortCityName(c.name ?? String(c.rs))]));
		const latest = new Map<number, LocalVote>();
		for (const v of votes) if (!latest.has(v.rs)) latest.set(v.rs, v);
		return [...latest.values()].map((v) => {
			const decision = type === BUERGERENTSCHEID ? decisionOf(v) : null;
			const winner = decision?.answer ?? (type === BUERGERENTSCHEID ? null : electedMayor(v));
			const votesOf = v.options.find((o) => o.name === winner)?.votes;
			return {
				rs: v.rs,
				city: nameOf.get(v.rs)!,
				date: v.date,
				runoff: v.runoff,
				complete: v.complete,
				question: v.question,
				turnout: turnoutOf(v),
				winner,
				share: votesOf === undefined ? null : (votesOf / v.valid) * 100,
				binding: decision?.binding ?? null
			};
		});
	});
}

/** The types of `local_vote` that have results. */
export const getLocalVoteTypes = (db: Db): Promise<number[]> =>
	memo('localVoteTypes', null, async () =>
		(await db.selectDistinct({ type: localVote.electionType }).from(localVote)).map((r) => r.type)
	);

/** One line per candidate or answer, for the CSV file. */
export async function getLocalVoteRows(db: Db, type: number) {
	const rows = await db
		.select({ vote: localVote, cityName: cities.name })
		.from(localVote)
		.innerJoin(cities, eq(cities.rs, localVote.rs))
		.where(eq(localVote.electionType, type))
		.orderBy(sql`${localVote.date}, ${localVote.rs}, ${localVote.runoff}, ${localVote.electionId}`);
	return rows.flatMap(({ vote: v, cityName }) => {
		const decision = type === BUERGERENTSCHEID ? decisionOf(v) : null;
		const winner = decision?.answer ?? (type === BUERGERENTSCHEID ? null : electedMayor(v));
		return v.options.map((o) => ({
			rs: v.rs,
			cityName,
			date: v.date,
			title: v.title,
			runoff: v.runoff,
			question: v.question,
			complete: v.complete,
			votesEligible: v.eligible,
			voters: v.voters,
			turnout: turnoutOf(v),
			invalidBallots: v.invalid,
			validBallots: v.valid,
			quorum: decision?.quorum ?? null,
			quorumReached: decision?.binding ?? null,
			option: o.name,
			voteCount: o.votes,
			won: o.name === winner
		}));
	});
}
