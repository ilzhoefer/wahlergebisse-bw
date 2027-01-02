import { and, eq, isNull } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { electionVoteDistrictMapping } from '#lib/server/db/schema.ts';
import type { Logger } from './client';
import { inTransaction } from './transaction';

type Db = typeof DbType;

export interface VoteDistrictRow {
	rs: number;
	districtId: number;
}

/**
 * Imports the official statewide Gemeinde -> Wahlkreis assignment (see
 * `scripts/prepare-vote-districts.ts` for where `rows` comes from) into
 * `election_vote_district_mapping`, one whole-municipality row per Gemeinde (`psId` left null) — several
 * for a Gemeinde split into Wahlkreise, which is how the later steps recognise one.
 * Stuttgart is deliberately absent from `rows` — it alone is resolved dynamically, per polling
 * station, by `updateMappingStuttgart`, since its single Gemeinde straddles more than one Wahlkreis.
 *
 * Without this, `updateAggregateDistrict` leaves the other municipalities' votes out of the Wahlkreise.
 */
export async function importVoteDistrictMapping(
	db: Db,
	rows: VoteDistrictRow[],
	date: string,
	electionTypeId: number,
	log: Logger
) {
	if (rows.length === 0) {
		log(
			`Keine Wahlkreis-Gemeinden-Zuordnung für ${date} vorhanden, überspringe`,
			undefined,
			'warn'
		);
		return;
	}
	// Replaced as a whole: a Gemeinde whose assignment was corrected must not keep its old Wahlkreis
	// next to the new one.
	await inTransaction(db, async (tx) => {
		await tx
			.delete(electionVoteDistrictMapping)
			.where(
				and(
					eq(electionVoteDistrictMapping.electionType, electionTypeId),
					eq(electionVoteDistrictMapping.date, date),
					isNull(electionVoteDistrictMapping.psId)
				)
			);
		await tx
			.insert(electionVoteDistrictMapping)
			.values(rows.map((row) => ({ ...row, electionType: electionTypeId, date, psId: null })))
			.onConflictDoNothing();
	});
	log(`${rows.length} Gemeinden-Wahlkreis-Zuordnungen importiert`);
}
