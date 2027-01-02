import { sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { ORTSCHAFTSRATSWAHL } from '#lib/electionTypeId.ts';
import { ortschaftName } from '#lib/ortschaftName.ts';
import { LOCAL_LIST_COLORS } from '#lib/server/map/queries.ts';
import { WAEHLERVEREINIGUNGEN_FAMILY } from '#lib/server/scraper/partyFamily.ts';

type Db = typeof DbType;

/** One Ortschaft's own council election. */
export interface Ortschaft {
	electionId: number;
	name: string;
	/** In %. */
	turnout: number | null;
	/** Most votes first. `share` in %. */
	lists: { name: string; color: string; votes: number; share: number; members: string[] }[];
	/** Elected, but the source doesn't say on which list. */
	otherMembers: string[];
	seats: number;
}

/** "Sonstige"; like the Wählervereinigungen not one party, see partyFamily.ts. */
const SONSTIGE_FAMILY = 91;

/** The Ortschaftsräte elected on `date`, by name. Everywhere else a Gemeinde's are added up. */
export async function getOrtschaften(
	db: Db,
	rs: number,
	date: string,
	cityName: string
): Promise<Ortschaft[]> {
	const scope = sql`e.rs = ${rs} AND e.election_type = ${ORTSCHAFTSRATSWAHL} AND e.date = ${date}`;
	const [turnouts, lists, members] = (await Promise.all([
		db.execute(sql`
			SELECT e.election_id, min(e.election_name) AS name,
				sum(r.voters)::float8 AS voters, sum(r.votes_eligible)::float8 AS eligible
			FROM elections e
			JOIN election_result_ps r ON r.rs = e.rs AND r.election_id = e.election_id
			WHERE ${scope}
			GROUP BY 1
		`),
		db.execute(sql`
			WITH votes AS (
				SELECT er.election_id, er.party_id, sum(er.vote_count)::float8 AS votes
				FROM elections e
				JOIN election_result er ON er.rs = e.rs AND er.election_id = e.election_id
				WHERE ${scope}
				GROUP BY 1, 2
			)
			SELECT v.election_id, v.party_id, v.votes, min(ep.name) AS name,
				-- A joint list has several families, and then no colour of its own.
				CASE WHEN count(DISTINCT epf.party_family_id) = 1
					AND min(epf.party_family_id) NOT IN (${WAEHLERVEREINIGUNGEN_FAMILY}, ${SONSTIGE_FAMILY})
					THEN min(p.color) END AS color
			FROM votes v
			JOIN election_party ep ON ep.rs = ${rs} AND ep.election_id = v.election_id
				AND ep.party_id = v.party_id
			LEFT JOIN election_party_family epf ON epf.rs = ep.rs AND epf.election_id = ep.election_id
				AND epf.party_id = ep.party_id AND epf.votetype_id = ep.votetype_id
			LEFT JOIN party p ON p.party_family_id = epf.party_family_id
			GROUP BY 1, 2, 3
			ORDER BY v.votes DESC
		`),
		db.execute(sql`
			SELECT c.election_id, c.party_id, c.name FROM election_elected_candidates c
			JOIN elections e ON e.rs = c.rs AND e.election_id = c.election_id
			WHERE ${scope}
			ORDER BY c.name
		`)
	])) as unknown as [
		{ election_id: number; name: string; voters: number | null; eligible: number | null }[],
		{ election_id: number; party_id: number; votes: number; name: string; color: string | null }[],
		{ election_id: number; party_id: number | null; name: string }[]
	];

	return turnouts
		.map((t) => {
			const ownLists = lists.filter((l) => l.election_id === t.election_id);
			const ownMembers = members.filter((c) => c.election_id === t.election_id);
			const all = ownLists.reduce((sum, l) => sum + l.votes, 0);
			const listed = new Set(ownLists.map((l) => l.party_id));
			let local = 0;
			return {
				electionId: t.election_id,
				name: ortschaftName(t.name, cityName),
				turnout: t.voters && t.eligible ? (t.voters / t.eligible) * 100 : null,
				lists: ownLists.map((l) => ({
					name: l.name,
					color: l.color ?? LOCAL_LIST_COLORS[local++ % LOCAL_LIST_COLORS.length],
					votes: l.votes,
					share: all > 0 ? (l.votes / all) * 100 : 0,
					members: ownMembers.filter((c) => c.party_id === l.party_id).map((c) => c.name)
				})),
				otherMembers: ownMembers
					.filter((c) => c.party_id === null || !listed.has(c.party_id))
					.map((c) => c.name),
				seats: ownMembers.length
			};
		})
		.filter((o) => o.lists.length > 0)
		.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
