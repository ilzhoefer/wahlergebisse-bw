import { sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { OPEN_DATA_PS_ID } from '#lib/server/scraper/openDataStation.ts';
import type { RegionBreakdownParams } from './queries.ts';

/**
 * How many Wahlbezirke each area has, and for how many of them there is no result, by the area's key as
 * in `RegionBreakdown`. Gemeinden without any result don't count: the map has a note of its own on those.
 */
export async function getMissingStations(
	db: typeof DbType,
	{ grain, rsList, electionType, date, voteType }: RegionBreakdownParams
): Promise<Map<string, { stations: number; stationsMissing: number }>> {
	if (grain === 'wahlbezirk' || (grain !== 'wahlkreis' && !rsList?.length)) return new Map();
	const prefix = (digits: number) =>
		sql.raw(`rpad(substr(ps.rs::text, 1, ${digits}), 11, '0')::bigint`);
	const area = {
		gemeinde: sql`ps.rs`,
		kreis: prefix(4),
		regierungsbezirk: prefix(2),
		wahlkreis: sql`coalesce(s.district_id, g.district_id)`
	}[grain];
	// A Gemeinde split across Wahlkreise can have whole-Gemeinde rows besides those of its stations; only
	// the latter count then. Two joins, as one with OR takes seconds.
	const mapping = sql`FROM election_vote_district_mapping
		WHERE election_type = ${electionType} AND date = ${date}`;
	const districts = sql`
		LEFT JOIN (SELECT DISTINCT rs, ps_id, district_id ${mapping} AND ps_id IS NOT NULL) s
			ON s.rs = ps.rs AND s.ps_id = ps.ps_id
		LEFT JOIN (
			SELECT rs, min(district_id) AS district_id ${mapping}
			GROUP BY rs HAVING bool_and(ps_id IS NULL)
		) g ON g.rs = ps.rs`;
	const rows = await db.execute(sql`
		WITH own AS (
			SELECT rs, election_id FROM elections
			WHERE election_type = ${electionType} AND date = ${date}
		),
		counted AS (
			SELECT DISTINCT rs, election_id, ps_id FROM election_result_ps JOIN own USING (rs, election_id)
			${voteType ? sql`WHERE votetype_id = ${Number(voteType)}` : sql``}
		)
		SELECT ${area}::text AS key, count(*)::int AS stations,
			(count(*) FILTER (WHERE c.ps_id IS NULL))::int AS missing
		FROM polling_stations ps
		JOIN own USING (rs, election_id)
		LEFT JOIN counted c ON c.rs = ps.rs AND c.election_id = ps.election_id AND c.ps_id = ps.ps_id
		${grain === 'wahlkreis' ? districts : sql``}
		WHERE ps.ps_id <> ${OPEN_DATA_PS_ID} AND ps.rs IN (SELECT rs FROM counted)
			${
				grain === 'wahlkreis'
					? sql`AND ${area} IS NOT NULL`
					: sql`AND ${area} IN (${sql.join(
							rsList!.map((rs) => sql`${rs}`),
							sql`, `
						)})`
			}
		GROUP BY 1
	`);
	return new Map(
		(rows as unknown as { key: string; stations: number; missing: number }[]).map((r) => [
			r.key,
			{ stations: r.stations, stationsMissing: r.missing }
		])
	);
}
