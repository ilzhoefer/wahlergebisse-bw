/**
 * Votes cast at the polling station ("Urne") and by post ("Brief") apart. The aggregate tables hold only
 * their sum, so these come straight from the Wahlbezirke — and are memoized until the next crawl.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { memo } from '#lib/server/queryCache.ts';

type Db = typeof DbType;

export type Ballots = 'urne' | 'brief';
export type BallotGrain = 'gemeinde' | 'kreis' | 'regierungsbezirk' | 'wahlkreis';

export interface BallotRow {
	/** rs, or the Wahlkreis's districtId. */
	area: number;
	votetypeId: number;
	partyFamilyId: number;
	nameShort: string | null;
	color: string | null;
	voteCount: number;
	/** As a fraction, like in the aggregate tables. */
	votePercent: string | null;
}

/**
 * Gemeinden without counted votes of both kinds. They are left out of either, also in the areas above
 * them: small ones count postal votes together with the others or elsewhere, and on election night
 * postal votes often come last.
 */
export function getIncomparable(db: Db, electionType: number, date: string): Promise<number[]> {
	return memo('ballotsIncomparable', { electionType, date }, async () => {
		const rows = (await db.execute(sql`
			SELECT r.rs::float8 AS rs
			FROM elections e
			JOIN election_result_ps r ON r.rs = e.rs AND r.election_id = e.election_id
			JOIN polling_stations ps ON ps.rs = r.rs AND ps.election_id = r.election_id
				AND ps.ps_id = r.ps_id
			WHERE e.election_type = ${electionType} AND e.date = ${date}
			GROUP BY r.rs
			HAVING count(*) FILTER (WHERE ps.is_postal AND r.votes_cast > 0) = 0
				OR count(*) FILTER (WHERE ps.is_postal IS NOT TRUE AND r.votes_cast > 0) = 0
		`)) as unknown as { rs: number }[];
		return rows.map((r) => Number(r.rs));
	});
}

/** Every party family's votes of one kind, per area; areas without a comparison are missing. */
export async function getBallotRows(
	db: Db,
	params: {
		grain: BallotGrain;
		electionType: number;
		date: string;
		ballots: Ballots;
		rsList?: number[];
	}
): Promise<BallotRow[]> {
	const { rsList, ballots, ...all } = params;
	// One Gemeinde is quick to look up; several are picked from all of them, which are kept.
	const both =
		params.grain === 'gemeinde' && rsList?.length === 1
			? await load(db, all, rsList[0])
			: await memo('ballotRows', all, () => load(db, all));
	const rows = both[ballots];
	if (!rsList || params.grain === 'wahlkreis') return rows;
	const wanted = new Set(rsList);
	return rows.filter((r) => wanted.has(r.area));
}

async function load(
	db: Db,
	{ grain, electionType, date }: { grain: BallotGrain; electionType: number; date: string },
	rs?: number
): Promise<Record<Ballots, BallotRow[]>> {
	const incomparable = await getIncomparable(db, electionType, date);
	const area = {
		wahlkreis: 'coalesce(own.district_id, whole.district_id)',
		gemeinde: 'e.rs',
		kreis: "rpad(substr(e.rs::text, 1, 4), 11, '0')::bigint",
		regierungsbezirk: "rpad(substr(e.rs::text, 1, 2), 11, '0')::bigint"
	}[grain];
	/** Joins and conditions shared by the two sums below, over the rows of `r`. */
	const from = (table: string): SQL => sql`
		FROM elections e
		JOIN ${sql.raw(table)} r ON r.rs = e.rs AND r.election_id = e.election_id
		JOIN polling_stations ps ON ps.rs = r.rs AND ps.election_id = r.election_id
			AND ps.ps_id = r.ps_id
		${
			grain === 'wahlkreis'
				? // Like updateAggregateDistrict: in a city with several Wahlkreise each Wahlbezirk has its
					// own, anywhere else the Gemeinde has one. A mapping may be there more than once.
					sql`LEFT JOIN (SELECT rs, ps_id, min(district_id) AS district_id
							FROM election_vote_district_mapping
							WHERE election_type = ${electionType} AND date = ${date} AND ps_id IS NOT NULL
							GROUP BY 1, 2) own ON own.rs = r.rs AND own.ps_id = r.ps_id
						LEFT JOIN (SELECT rs, min(district_id) AS district_id
							FROM election_vote_district_mapping
							WHERE election_type = ${electionType} AND date = ${date}
							GROUP BY 1 HAVING count(ps_id) = 0) whole ON whole.rs = r.rs`
				: sql``
		}
		WHERE e.election_type = ${electionType} AND e.date = ${date}
			${rs === undefined ? sql`` : sql`AND e.rs = ${rs}`}
			${incomparable.length ? sql`AND e.rs NOT IN (${sql.join(incomparable, sql`, `)})` : sql``}
		GROUP BY`;
	const result = (await db.execute(sql`
		WITH totals AS (
			SELECT ${sql.raw(area)} AS area, r.votetype_id, ps.is_postal IS TRUE AS postal,
				sum(r.votes_cast) AS votes
			${from('election_result_ps')} 1, 2, 3
		),
		-- Per ballot list first: the families multiply the rows of joint lists.
		lists AS (
			SELECT ${sql.raw(area)} AS area, e.rs, e.election_id, r.party_id, r.votetype_id,
				ps.is_postal IS TRUE AS postal, sum(r.vote_count) AS votes
			${from('election_result')} 1, 2, 3, 4, 5, 6
		),
		parties AS (
			SELECT l.area, l.votetype_id, l.postal, epf.party_family_id, sum(l.votes) AS votes
			FROM lists l
			JOIN election_party_family epf ON epf.rs = l.rs AND epf.election_id = l.election_id
				AND epf.party_id = l.party_id AND epf.votetype_id = l.votetype_id
			GROUP BY 1, 2, 3, 4
		)
		SELECT x.area::float8 AS area, x.votetype_id, x.postal, x.party_family_id, p.name_short, p.color,
			coalesce(x.votes, 0)::float8 AS votes, (x.votes / nullif(t.votes, 0))::text AS share
		FROM parties x
		JOIN totals t ON t.area = x.area AND t.votetype_id = x.votetype_id AND t.postal = x.postal
		JOIN party p ON p.party_family_id = x.party_family_id
	`)) as unknown as Record<string, unknown>[];
	const rows: Record<Ballots, BallotRow[]> = { urne: [], brief: [] };
	for (const r of result)
		rows[r.postal ? 'brief' : 'urne'].push({
			area: Number(r.area),
			votetypeId: Number(r.votetype_id),
			partyFamilyId: Number(r.party_family_id),
			nameShort: r.name_short as string | null,
			color: r.color as string | null,
			voteCount: Number(r.votes),
			votePercent: r.share as string | null
		});
	return rows;
}
