import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { elections, pollingStations } from '#lib/server/db/schema.ts';
import type { Logger } from './client';
import { deleteElection } from './resetElectionData';
import { inTransaction } from './transaction';

type Db = typeof DbType;

export interface OwnElection {
	electionId: number;
	resultId: string;
	name: string;
}

/** Ortschaftsratswahl, and "Andere": whatever that is, one doesn't stand in for another. */
const ONE_PER_ORTSCHAFT = [8, 10];
export const isTest = (name: string) => /test/i.test(name);
export const isRunoff = (name: string) => /stichwahl|neuwahl|2\. wahlgang/i.test(name);

/**
 * Per Gemeinde (rs) the elections of one type and day to import from komm.one. Everything after the
 * import (aggregates, map, Gemeinde page, CSV) adds up what is stored for a Gemeinde, type and day, so
 * this decides what may be added up:
 *
 * - Ortschaftsräte: all of them. Each Ortschaft votes on its own, so their sum is the Gemeinde's
 *   Ortschaften together, and turnout is voters by Wahlberechtigte of just those Ortschaften.
 * - Any other type: a single one, as two would be the same voters counted twice. komm.one files a
 *   mayor's Stichwahl (until 2023: Neuwahl) under the day of the first round; the first round is the
 *   election that was held on that day, so that one is taken. Trial runs ("Test …") come last, and
 *   the lowest id decides between what is left.
 *
 * Without a result_id an election isn't from the JSON API but from the html5/Kreis open-data imports,
 * whose data the JSON endpoints lack or only partly have (no postal districts).
 */
export async function ownElections(
	db: Db,
	date: string,
	electionTypeId: number
): Promise<Map<number, OwnElection[]>> {
	const rows = await db
		.select({
			rs: elections.rs,
			electionId: elections.electionId,
			resultId: elections.resultId,
			name: elections.electionName
		})
		.from(elections)
		.where(
			and(
				eq(elections.date, date),
				eq(elections.electionType, electionTypeId),
				isNotNull(elections.resultId)
			)
		)
		.orderBy(asc(elections.electionId));
	const byRs = new Map<number, OwnElection[]>();
	for (const { rs, electionId, resultId, name } of rows)
		byRs.set(rs, [...(byRs.get(rs) ?? []), { electionId, resultId: resultId!, name: name ?? '' }]);
	for (const [rs, list] of byRs) byRs.set(rs, electionsToImport(electionTypeId, list));
	return byRs;
}

/** See `ownElections`; `list` is in order of the ids. */
export function electionsToImport<T extends { name: string }>(
	electionTypeId: number,
	list: T[]
): T[] {
	if (ONE_PER_ORTSCHAFT.includes(electionTypeId)) {
		const real = list.filter((e) => !isTest(e.name));
		return real.length > 0 ? real : list;
	}
	const rank = (e: T) => (isTest(e.name) ? 2 : 0) + (isRunoff(e.name) ? 1 : 0);
	return [...list].sort((a, b) => rank(a) - rank(b)).slice(0, 1);
}

/** Removes what is stored of elections `ownElections` doesn't pick: they used to be picked at random,
 * and an older crawl's other choice would now be added to this one's. */
export async function dropUnusedElections(
	db: Db,
	date: string,
	electionTypeId: number,
	log: Logger
) {
	const used = await ownElections(db, date, electionTypeId);
	const stored = await db
		.selectDistinct({
			rs: elections.rs,
			electionId: elections.electionId,
			name: elections.electionName
		})
		.from(elections)
		.innerJoin(
			pollingStations,
			and(
				eq(pollingStations.rs, elections.rs),
				eq(pollingStations.electionId, elections.electionId)
			)
		)
		.where(
			and(
				eq(elections.date, date),
				eq(elections.electionType, electionTypeId),
				isNotNull(elections.resultId)
			)
		);
	for (const e of stored) {
		if (used.get(e.rs)?.some((u) => u.electionId === e.electionId)) continue;
		await inTransaction(db, (tx) => deleteElection(tx, e.rs, e.electionId));
		log(`rs=${e.rs}: "${e.name}" zählt nicht neben der eigentlichen Wahl, entfernt`);
	}
}
