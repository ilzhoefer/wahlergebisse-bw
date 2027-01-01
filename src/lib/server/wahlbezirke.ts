/**
 * One election in one Gemeinde by Wahlbezirk, for the Gemeinde page: the full table (loaded when it is
 * opened) and, from it, how far each party's share varies.
 */
import { sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { memo } from '#lib/server/queryCache.ts';
import type { RegionBreakdownRow } from '#lib/server/map/queries.ts';

type Db = typeof DbType;

export interface Wahlbezirk {
	id: number;
	name: string;
	address: string | null;
	postal: boolean;
	/** In %, of those who voted here in person; null for postal districts, which have no electorate. */
	turnout: number | null;
	ballots: number;
	votes: number;
	/** Votes per `WahlbezirkTable.parties`; what is missing to `votes` went to smaller ones. */
	partyVotes: number[];
}

export interface WahlbezirkTable {
	parties: { name: string; color: string | null }[];
	stations: Wahlbezirk[];
}

export interface WahlbezirkSummary {
	total: number;
	postal: number;
	/** Names of the Wahlbezirke `spread` compares. */
	compared: string[];
	/** Largest party first, with its share in each of `compared` in % to one decimal; empty with too
	 * few Wahlbezirke to compare. */
	spread: {
		name: string;
		color: string | null;
		shares: number[];
		/** Indexes into `compared`. */
		weakest: number;
		strongest: number;
	}[];
}

const MAX_PARTIES = 8;
/** Below this many valid ballots a few people decide the share. */
export const SPREAD_MIN_BALLOTS = 200;
const SPREAD_MIN_STATIONS = 3;
/** "Wählervereinigungen" and "Sonstige" (see partyFamily.ts): their lists go by their own names. */
const CATCH_ALL_FAMILIES = [90, 91];

export interface WahlbezirkParams {
	rs: number;
	electionType: number;
	date: string;
	voteType: '0' | '1';
}

/**
 * Null where there is nothing to compare: a single Wahlbezirk, or several elections of one type on
 * one day (Ortschaftsräte), whose Wahlbezirke don't belong in one table. `rows` is the Gemeinde's
 * breakdown, whose names and order the columns take over.
 */
export function getWahlbezirke(
	db: Db,
	params: WahlbezirkParams,
	rows: RegionBreakdownRow[]
): Promise<WahlbezirkTable | null> {
	return memo('wahlbezirke', params, () => load(db, params, rows));
}

async function load(
	db: Db,
	{ rs, electionType, date, voteType }: WahlbezirkParams,
	rows: RegionBreakdownRow[]
): Promise<WahlbezirkTable | null> {
	const scope = sql`e.rs = ${rs} AND e.election_type = ${electionType} AND e.date = ${date}`;
	const votetype = Number(voteType);
	const stations = (await db.execute(sql`
		SELECT r.election_id, r.ps_id, ps.name, ps.adress AS address,
			coalesce(ps.is_postal, false) AS postal, r.votes_eligible::float8 AS eligible,
			r.voters::float8 AS voters, r.valid_ballots::float8 AS ballots, r.votes_cast::float8 AS votes
		FROM elections e
		JOIN election_result_ps r ON r.rs = e.rs AND r.election_id = e.election_id
		JOIN polling_stations ps ON ps.rs = r.rs AND ps.election_id = r.election_id
			AND ps.ps_id = r.ps_id
		WHERE ${scope} AND r.votetype_id = ${votetype} AND r.votes_cast > 0
	`)) as unknown as {
		election_id: number;
		ps_id: number;
		name: string | null;
		address: string | null;
		postal: boolean;
		eligible: number | null;
		voters: number | null;
		ballots: number | null;
		votes: number;
	}[];
	if (stations.length < 2 || new Set(stations.map((s) => s.election_id)).size > 1) return null;

	const [lists, results] = (await Promise.all([
		db.execute(sql`
			SELECT ep.party_id, min(ep.name) AS name,
				array_agg(DISTINCT p.party_family_id) AS families, min(p.name_short) AS family_name
			FROM elections e
			JOIN election_party ep ON ep.rs = e.rs AND ep.election_id = e.election_id
			JOIN election_party_family epf ON epf.rs = ep.rs AND epf.election_id = ep.election_id
				AND epf.party_id = ep.party_id AND epf.votetype_id = ep.votetype_id
			JOIN party p ON p.party_family_id = epf.party_family_id
			WHERE ${scope} AND ep.votetype_id = ${votetype}
			GROUP BY 1
		`),
		db.execute(sql`
			SELECT er.ps_id, er.party_id, sum(er.vote_count)::float8 AS votes
			FROM elections e
			JOIN election_result er ON er.rs = e.rs AND er.election_id = e.election_id
			WHERE ${scope} AND er.votetype_id = ${votetype}
			GROUP BY 1, 2
		`)
	])) as unknown as [
		{ party_id: number; name: string; families: number[]; family_name: string }[],
		{ ps_id: number; party_id: number; votes: number | null }[]
	];

	const parties = rows
		.filter((r) => r.partyName != null)
		.slice(0, MAX_PARTIES)
		.map((r) => ({ name: r.partyName!, color: r.color }));
	const column = new Map(parties.map((p, i) => [p.name, i]));
	const columnOf = new Map(
		lists.map((l) => {
			const catchAll = l.families.every((f) => CATCH_ALL_FAMILIES.includes(Number(f)));
			// A list of one party goes by the party's name; local and joint lists by their own.
			const own = l.families.length === 1 && !catchAll ? l.family_name : l.name;
			return [l.party_id, column.get(own) ?? (catchAll ? column.get(l.family_name) : undefined)];
		})
	);

	const votesOf = new Map(stations.map((s) => [s.ps_id, parties.map(() => 0)]));
	for (const r of results) {
		const i = columnOf.get(r.party_id);
		const votes = votesOf.get(r.ps_id);
		if (i !== undefined && votes) votes[i] += r.votes ?? 0;
	}

	return {
		parties,
		stations: stations
			.map((s) => ({
				id: s.ps_id,
				// The Landtagswahl 2026 has the Gemeinde's ags before each number: "08115021-015-11 …".
				name: s.name?.replace(/^08\d{6}-/, '') ?? String(s.ps_id),
				address: s.address,
				postal: s.postal,
				turnout: s.postal || !s.eligible || s.voters == null ? null : (s.voters / s.eligible) * 100,
				ballots: s.ballots ?? s.voters ?? 0,
				votes: s.votes,
				partyVotes: votesOf.get(s.ps_id)!
			}))
			.sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
	};
}

export function summarize({ parties, stations }: WahlbezirkTable): WahlbezirkSummary {
	// Postal votes can't be assigned to one Wahlbezirk, and differ from the others everywhere.
	const comparable = stations.filter((s) => !s.postal && s.ballots >= SPREAD_MIN_BALLOTS);
	const enough = comparable.length >= SPREAD_MIN_STATIONS;
	return {
		total: stations.length,
		postal: stations.filter((s) => s.postal).length,
		compared: enough ? comparable.map((s) => s.name) : [],
		spread: !enough
			? []
			: parties.map((p, i) => {
					const exact = comparable.map((s) => (s.partyVotes[i] / s.votes) * 100);
					return {
						...p,
						shares: exact.map((v) => Math.round(v * 10) / 10),
						weakest: exact.indexOf(Math.min(...exact)),
						strongest: exact.indexOf(Math.max(...exact))
					};
				})
	};
}
