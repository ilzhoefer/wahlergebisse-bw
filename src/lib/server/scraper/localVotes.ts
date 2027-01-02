/**
 * Fills `local_vote`: the result of the whole Gemeinde for every round of a Bürgermeisterwahl and every
 * Bürgerentscheid, from the same komm.one file its result page is made of.
 */
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import {
	electionCandidate,
	elections,
	localVote,
	type LocalVoteOption
} from '#lib/server/db/schema.ts';
import { nameKey } from '#lib/server/map/queries.ts';
import { electedMayor, isPerson } from '#lib/localVote.ts';
import { BUERGERENTSCHEID, BUERGERMEISTERWAHL } from '#lib/electionTypeId.ts';
import {
	BASE,
	DEFAULT_PARALLEL,
	fallbackOnNotOk,
	fetchWithFallback,
	formatDateForUrl,
	padAgs,
	runWithConcurrency,
	type Logger
} from './client';
import { inTransaction } from './transaction';
import { isRunoff, isTest } from './ownElections';
import { parseGermanNumber } from './results';

type Db = typeof DbType;

interface Row {
	label: { labelKurz: string };
	zahl?: string;
	color?: string;
}
/** ergebnis_<result id>_0.json */
export interface GesamtergebnisResponse {
	Komponente?: {
		tabelle?: { zeilen?: Row[] };
		info?: { hinweis?: (string | null)[]; tabelle?: { zeilen?: Row[] } };
		gewaehlte_kandidaten?: { title?: string | null };
	};
}

export type LocalVoteResult = Pick<
	typeof localVote.$inferInsert,
	| 'question'
	| 'quorum'
	| 'eligible'
	| 'voters'
	| 'turnout'
	| 'invalid'
	| 'valid'
	| 'options'
	| 'complete'
>;

/** Null if the file has no result (yet). */
export function parseLocalVote(
	content: GesamtergebnisResponse | null,
	electionTypeId: number
): LocalVoteResult | null {
	const k = content?.Komponente;
	const rows = k?.tabelle?.zeilen;
	const info = k?.info?.tabelle?.zeilen;
	if (!Array.isArray(rows) || !Array.isArray(info)) return null;
	const figure = (...labels: string[]) =>
		parseGermanNumber(info.find((r) => labels.includes(r.label.labelKurz))?.zahl);
	const valid = figure('gültige Stimmen', 'gültige Stimmzettel');
	if (!valid) return null;
	const options = rows.map((r): LocalVoteOption => ({
		name: r.label.labelKurz.trim(),
		votes: parseGermanNumber(r.zahl) ?? 0,
		color: r.color ?? null
	}));
	// "13 von 13 Ergebnissen"
	const counted = (k?.info?.hinweis ?? [])
		.map((h) => /^(\d+) von (\d+) /.exec(h ?? ''))
		.find((x) => x !== null);
	// The heading over "Es wurde mit 'Ja' gestimmt." is the question, over an elected mayor it is not.
	const heading = k?.gewaehlte_kandidaten?.title?.replace(/\s+/g, ' ').trim();
	return {
		question: (electionTypeId === BUERGERENTSCHEID && heading) || null,
		eligible: figure('Wahlberechtigte'),
		voters: figure('Wähler/-innen', 'Wähler/innen'),
		invalid: figure('ungültige Stimmen', 'ungültige Stimmzettel'),
		valid,
		options,
		complete: !counted || counted[1] === counted[2]
	};
}

/** "07.12.2025 / 21.12.2025": the runoff's day, if the Wahltermin names it. */
export function runoffDate(datumString: string | null | undefined): string | null {
	const m = /\/ *(\d\d)\.(\d\d)\.(\d{4})/.exec(datumString ?? '');
	return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Adds a round, or replaces what is stored of it. */
export function storeLocalVote(
	db: Db,
	key: { rs: number; electionId: number },
	values: Omit<typeof localVote.$inferInsert, 'id' | 'rs' | 'electionId'>
) {
	return inTransaction(db, async (tx) => {
		await tx
			.insert(localVote)
			.values({ ...key, ...values })
			.onConflictDoUpdate({ target: [localVote.electionId, localVote.rs], set: values });
		if (values.electionType === BUERGERMEISTERWAHL) await storeCandidates(tx, key, values);
	});
}

/** For the candidate pages and the search. */
async function storeCandidates(
	tx: Db,
	{ rs, electionId }: { rs: number; electionId: number },
	vote: LocalVoteResult & { date: string; runoff: boolean }
) {
	const c = electionCandidate;
	await tx.delete(c).where(and(eq(c.rs, rs), eq(c.electionId, electionId)));
	const winner = electedMayor({
		...vote,
		eligible: vote.eligible ?? null
	});
	// Without a winner nobody was elected, unless it isn't known yet or was decided by lot.
	const open = !vote.complete || (vote.runoff && winner === null);
	const people = vote.options.flatMap((o, i) =>
		isPerson(o.name) && nameKey(o.name)
			? {
					rs,
					electionId,
					electionType: BUERGERMEISTERWAHL,
					date: vote.date,
					partyId: i + 1,
					name: o.name,
					nameKey: nameKey(o.name),
					votes: o.votes,
					elected: open ? null : o.name === winner
				}
			: []
	);
	if (people.length > 0) await tx.insert(c).values(people);
}

/** Fetches all rounds filed under `date`. What can't be fetched keeps what is stored. */
export async function updateLocalVotes(
	db: Db,
	cityList: { rs: number; ags: number; name: string | null }[],
	date: string,
	electionTypeId: number,
	log: Logger,
	parallel = DEFAULT_PARALLEL
) {
	const rows = await db
		.select({
			rs: elections.rs,
			electionId: elections.electionId,
			name: elections.electionName,
			resultId: elections.resultId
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
	const cityByRs = new Map(cityList.map((c) => [c.rs, c]));
	const wanted = rows.filter((e) => cityByRs.has(e.rs) && !isTest(e.name ?? ''));
	let stored = 0;
	await runWithConcurrency(wanted, parallel, async (e) => {
		const city = cityByRs.get(e.rs)!;
		const termin = `${BASE}/wahltermin-${formatDateForUrl(date)}/${padAgs(city.ags)}`;
		const [current, old] = [`${termin}/daten/api`, `${termin}/api/praesentation`];
		const file = `wahl_${e.electionId}/ergebnis_${e.resultId}_0.json`;
		const { content } = await fetchWithFallback<GesamtergebnisResponse>(
			`${current}/${file}`,
			`${old}/${file}`,
			fallbackOnNotOk
		);
		const result = parseLocalVote(content, electionTypeId);
		if (!result) {
			log(`${city.name ?? city.rs}: kein Ergebnis für "${e.name}"`, undefined, 'warn');
			return;
		}
		const runoff = isRunoff(e.name ?? '');
		const ownDay = runoff
			? runoffDate(
					(
						await fetchWithFallback<{ datum_string?: string }>(
							`${current}/termin.json`,
							`${old}/termin.json`,
							fallbackOnNotOk
						)
					).content?.datum_string
				)
			: null;
		const values = {
			...result,
			electionType: electionTypeId,
			date: ownDay ?? date,
			title: e.name ?? '',
			runoff,
			sourceUrl: `${termin}/praesentation/ergebnis.html?wahl_id=${e.electionId}&stimmentyp=0&id=${e.resultId}`
		};
		await storeLocalVote(db, { rs: e.rs, electionId: e.electionId }, values);
		stored++;
	});
	log(`${stored} von ${wanted.length} Gesamtergebnissen gespeichert`);
}
