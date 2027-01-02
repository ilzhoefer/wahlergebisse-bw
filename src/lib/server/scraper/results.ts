import { and, eq, sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import {
	elections,
	electionsVotetypes,
	pollingStations,
	electionResult,
	electionResultPs,
	electionParty,
	electionPartyFamily
} from '#lib/server/db/schema.ts';
import {
	BASE,
	padAgs,
	formatDateForUrl,
	fetchWithFallback,
	fallbackOnNotFound,
	progressEvery,
	runWithConcurrency,
	DEFAULT_PARALLEL,
	type Logger
} from './client';
import { OPEN_DATA_PS_ID } from './openDataStation';
import { ownElections } from './ownElections';
import { fetchStationCsv, readStationCsv, type StationVotes } from './stationOpenData';
import { deleteElection } from './resetElectionData';
import { inTransaction } from './transaction';

type Db = typeof DbType;

const STUTTGART_RS = 81110000000;
/** The `statusString` of a station whose result is in. */
const REPORTED = 'eingegangen';

interface ErgebnisInfoRow {
	label: { labelKurz: string };
	zahl?: string;
	prozent?: string;
}

interface ErgebnisRow {
	label: { labelKurz: string };
	color?: string;
	zahl?: string;
	prozent?: string;
	sub_zeilen?: { label: { labelKurz: string }; zahl?: string; prozent?: string }[];
}

interface ErgebnisGrafikBalken {
	bezeichnung: string;
	bezeichnungAusfuehrlich?: string;
}

interface ErgebnisResponse {
	Komponente: {
		info?: { tabelle?: { zeilen?: ErgebnisInfoRow[] } };
		tabelle?: { zeilen?: ErgebnisRow[] };
		/** Instead of a result: too few people voted here, their ballots are counted in another station. */
		hinweis_auszaehlung?: string;
		grafik?: { balken?: ErgebnisGrafikBalken[]; sonstigeBalken?: ErgebnisGrafikBalken[] };
	};
}

interface ResultRow {
	partyId: number;
	voteCount: number | null;
	votePercent: number | null;
	candidateName: string;
}

interface PartyRow {
	partyId: number;
	name: string;
	color: string | null;
	nameLong: string | null;
}

interface ResultMetadata {
	votesEligible: number | null;
	voters: number | null;
	invalidBallots: number | null;
	validBallots: number | null;
	votesCast: number | null;
	turnout: number | null;
}

interface StationResult {
	results: ResultRow[];
	resultsParty: PartyRow[];
	metadata: ResultMetadata;
}

/**
 * Port of `parse_number(x, locale = locale(decimal_mark = ","))`: strips anything that isn't a digit,
 * comma, minus or dot, drops `.` (thousands separator) and treats `,` as the decimal point.
 */
export function parseGermanNumber(value: string | undefined): number | null {
	if (value === undefined) return null;
	const cleaned = value
		.replace(/[^0-9,.-]/g, '')
		.replace(/\./g, '')
		.replace(',', '.');
	if (cleaned === '' || cleaned === '-') return null;
	const n = Number(cleaned);
	return Number.isFinite(n) ? n : null;
}

function numToStr(n: number | null): string | null {
	return n === null ? null : n.toString();
}

/** Port of `get_index` — first row whose `label.labelKurz` matches one of `keywords`, or null. */
function getIndex(rows: ErgebnisInfoRow[], keywords: string[]): number | null {
	const idx = rows.findIndex((r) => keywords.includes(r.label.labelKurz));
	return idx === -1 ? null : idx;
}

/**
 * Port of `get_results_single_ps`. `isPostalGuess` is the polling station's currently-stored
 * `is_postal` flag — if a "real" `Wahlberechtigte` (eligible-voters) row turns up despite that guess,
 * this retroactively corrects `polling_stations.is_postal` to `false` (see Phase 3 plan findings).
 */
export async function getResultsSinglePs(
	db: Db,
	params: {
		psId: number;
		isPostalGuess: boolean;
		ags: number;
		electionId: number;
		date: string;
		votetypeId: number;
		rs: number;
	}
): Promise<'unavailable' | StationResult> {
	const dateStr = formatDateForUrl(params.date);
	const agsStr = padAgs(params.ags);

	const { content } = await fetchWithFallback<ErgebnisResponse>(
		`${BASE}/wahltermin-${dateStr}/${agsStr}/daten/api/wahl_${params.electionId}/ergebnis_ebene_6_id_${params.psId}_${params.votetypeId}.json`,
		`${BASE}/wahltermin-${dateStr}/${agsStr}/api/praesentation/wahl_${params.electionId}/ergebnis_ebene_6_id_${params.psId}_${params.votetypeId}.json`,
		fallbackOnNotFound
	);

	const resultsRows = content?.Komponente?.tabelle?.zeilen;
	const infoRows = content?.Komponente?.info?.tabelle?.zeilen;
	if (!resultsRows && content?.Komponente?.hinweis_auszaehlung) {
		const none = { votesEligible: 0, voters: 0, invalidBallots: 0, validBallots: 0, votesCast: 0 };
		return { results: [], resultsParty: [], metadata: { ...none, turnout: null } };
	}
	if (!Array.isArray(resultsRows) || !Array.isArray(infoRows)) {
		return 'unavailable';
	}

	const indexEligible = getIndex(infoRows, ['Wahlberechtigte']);
	const indexVoters = getIndex(infoRows, ['Wähler/-innen', 'Wähler/innen']);
	const indexInvalid = getIndex(infoRows, ['ungültige Stimmen', 'ungültige Stimmzettel']);
	const indexVotes = getIndex(infoRows, ['gültige Stimmen']);
	let indexValid = getIndex(infoRows, ['gültige Stimmzettel', 'gültige Stimmen']);

	// For some elections the valid-ballots row is "---" because it's identical to votes cast.
	if (indexValid !== null && infoRows[indexValid].zahl === '---') {
		indexValid = indexVotes;
	}

	const rowAt = (idx: number | null) => (idx === null ? undefined : infoRows[idx]);

	const metadata: ResultMetadata = {
		votesEligible: indexEligible === null ? null : parseGermanNumber(rowAt(indexEligible)?.zahl),
		voters: parseGermanNumber(rowAt(indexVoters)?.zahl),
		invalidBallots: parseGermanNumber(rowAt(indexInvalid)?.zahl),
		validBallots: parseGermanNumber(rowAt(indexValid)?.zahl),
		votesCast: parseGermanNumber(rowAt(indexVotes)?.zahl),
		turnout: parseGermanNumber(rowAt(indexVoters)?.prozent)
	};

	if (indexEligible !== null && params.isPostalGuess) {
		// The overview step guessed "postal" but this station actually reports eligible voters — correct it.
		await db
			.update(pollingStations)
			.set({ isPostal: false })
			.where(
				and(
					eq(pollingStations.psId, params.psId),
					eq(pollingStations.rs, params.rs),
					eq(pollingStations.electionId, params.electionId),
					eq(pollingStations.date, params.date)
				)
			);
	}

	const partyData = [
		...(content!.Komponente.grafik?.balken ?? []),
		...(content!.Komponente.grafik?.sonstigeBalken ?? [])
	];
	const resultsParty: PartyRow[] = [];

	const results: ResultRow[] = [];
	resultsRows.forEach((row, i) => {
		// party_id is literally the 1-based loop index over this call's result rows, not a stable ID.
		const partyId = i + 1;

		const match = partyData.find((p) => p.bezeichnung === row.label.labelKurz);
		resultsParty.push({
			partyId,
			name: row.label.labelKurz,
			color: row.color ?? null,
			nameLong: match?.bezeichnungAusfuehrlich ?? null
		});

		if (!row.sub_zeilen) {
			// No candidate list under this row — for personalized elections the party's own label is the candidate.
			results.push({
				partyId,
				voteCount: parseGermanNumber(row.zahl),
				votePercent: parseGermanNumber(row.prozent),
				candidateName: row.label.labelKurz
			});
		} else {
			for (const person of row.sub_zeilen) {
				results.push({
					partyId,
					voteCount: parseGermanNumber(person.zahl),
					votePercent: parseGermanNumber(person.prozent),
					candidateName: person.label.labelKurz
				});
			}
		}
	});

	return { results, resultsParty, metadata };
}

/**
 * Port of `get_results_city`. A party's name is stored once per city, from the first station that has it,
 * with that station's `psId` only for Stuttgart's Bundestag election (`electionTypeId === 2`), whose
 * parties differ per polling station (multiple Wahlkreise).
 *
 * Fetched are the stations not done yet, so that the runs of an election night only ask for what is
 * new. Done is a station with figures whose counting status (`statusString` in the overview) is still
 * the one it had when they were fetched: interim figures come with another status than the final ones,
 * whatever the two are called. Without any figures a station isn't stored at all, unless its status
 * says that is its result. A figure komm.one corrects without touching the status, and interim figures
 * stored before the status was kept, need a full run.
 *
 * Some result files have no result in them although the station is counted (100 of Mannheim's 234,
 * Bundestagswahl 2025). Those come from the Gemeinde's open data, see `fillFromOpenData`.
 *
 * `parallel` cities are processed concurrently (see `runWithConcurrency`); see `updateElectionDates`
 * for why progress ticks use a shared "started so far" counter rather than the cityList array position.
 * Within one city, polling stations still run sequentially — only Stuttgart has enough of them for it
 * to matter, and city-level concurrency already parallelizes the other ~1100 single/few-station cities.
 */
export async function getResultsCity(
	db: Db,
	cityList: { rs: number; ags: number; name: string | null }[],
	date: string,
	electionTypeId: number,
	skipProcessed: boolean,
	log: Logger,
	parallel = DEFAULT_PARALLEL
) {
	const electionsByRs = await ownElections(db, date, electionTypeId);
	let started = 0;
	let completed = 0;
	await runWithConcurrency(
		cityList,
		parallel,
		async (city, slot) => {
			const cityLabel = city.name ?? String(city.rs);
			// See updateElectionDates for why `position` (log text only) and `completed` (the progress
			// tick's index) are kept separate — reusing `position` for both would make the bar jump
			// backwards whenever an earlier-started city finishes after later ones have already begun.
			const position = ++started;
			log(`[${position}/${cityList.length}] ${cityLabel}: Ergebnisse abrufen`, {
				level: 'city',
				index: completed,
				total: cityList.length,
				label: cityLabel,
				rs: city.rs,
				cityStatus: 'in_progress'
			});

			const own = electionsByRs.get(city.rs) ?? [];
			if (own.length === 0) {
				log(
					`${cityLabel}: keine passende Wahl gefunden, überspringe`,
					{
						level: 'city',
						index: ++completed,
						total: cityList.length,
						label: cityLabel,
						rs: city.rs,
						cityStatus: 'skipped'
					},
					'warn'
				);
				return;
			}

			let fetched = 0;
			for (const { electionId } of own)
				fetched += await getResultsElection(
					db,
					{ city, cityLabel, electionId, electionTypeId, date, skipProcessed, slot },
					log
				);
			if (fetched === 0) {
				log(`${cityLabel}: bereits vollständig verarbeitet, überspringe`, {
					level: 'city',
					index: ++completed,
					total: cityList.length,
					label: cityLabel,
					rs: city.rs,
					cityStatus: 'skipped'
				});
				return;
			}

			log('', {
				level: 'city',
				index: ++completed,
				total: cityList.length,
				label: cityLabel,
				rs: city.rs,
				cityStatus: 'done'
			});
		},
		(slot) => log('', { level: 'station', index: 0, total: 0, label: '', slot, closed: true })
	);
}

/** One election of `getResultsCity`; returns how many results were not done yet. */
async function getResultsElection(
	db: Db,
	params: {
		city: { rs: number; ags: number };
		cityLabel: string;
		electionId: number;
		electionTypeId: number;
		date: string;
		skipProcessed: boolean;
		slot: number;
	},
	log: Logger
): Promise<number> {
	const { city, cityLabel, electionId, electionTypeId, date, skipProcessed, slot } = params;
	const votetypes = await db
		.select()
		.from(electionsVotetypes)
		.where(and(eq(electionsVotetypes.rs, city.rs), eq(electionsVotetypes.electionId, electionId)));
	const allStations = await db
		.select()
		.from(pollingStations)
		.where(and(eq(pollingStations.rs, city.rs), eq(pollingStations.electionId, electionId)));
	const stations = allStations.filter((ps) => ps.psId !== OPEN_DATA_PS_ID);

	const key = (psId: number, votetypeId: number) => `${psId}:${votetypeId}`;
	const stored = new Map(
		(
			await db
				.select()
				.from(electionResultPs)
				.where(and(eq(electionResultPs.rs, city.rs), eq(electionResultPs.electionId, electionId)))
		).map((r) => [key(r.psId, r.votetypeId), r])
	);
	const isDone = (ps: (typeof stations)[number], votetypeId: number) => {
		const row = stored.get(key(ps.psId, votetypeId));
		if (!skipProcessed || !row) return false;
		if (row.status !== null && row.status !== ps.status) return false;
		// votes_eligible = 0: see neutralizeCentralCountPlaceholders.
		return hasFigures(row) || row.status === REPORTED || Number(row.votesEligible ?? NaN) === 0;
	};
	const open = stations
		.map((ps) => ({ ps, votetypeIds: votetypes.map((v) => v.votetypeId) }))
		.map(({ ps, votetypeIds }) => ({ ps, votetypeIds: votetypeIds.filter((v) => !isDone(ps, v)) }))
		.filter(({ votetypeIds }) => votetypeIds.length > 0);
	if (open.length === 0) return 0;

	const partyKeys = new Set(
		(
			await db
				.select({ partyId: electionParty.partyId, votetypeId: electionParty.votetypeId })
				.from(electionParty)
				.where(and(eq(electionParty.rs, city.rs), eq(electionParty.electionId, electionId)))
		).map((p) => key(p.partyId, p.votetypeId))
	);
	const perStation = electionTypeId === 2 && city.rs === STUTTGART_RS;
	let openDataDropped = false;
	let waiting = 0;
	const unavailable: { ps: (typeof stations)[number]; votetypeId: number }[] = [];

	const store = async (
		ps: (typeof stations)[number],
		votetypeId: number,
		result: StationResult
	): Promise<void> => {
		const { results, resultsParty, metadata } = result;
		const reported = hasFigures(metadata) || ps.status === REPORTED;
		if (!reported) waiting++;

		await inTransaction(db, async (tx) => {
			const scope = { rs: city.rs, electionId, psId: ps.psId, votetypeId };
			if (reported && !openDataDropped) {
				if (await dropOpenDataResult(tx, city.rs, electionId, electionTypeId, date))
					partyKeys.clear();
				openDataDropped = true;
			}
			for (const table of [electionResult, electionResultPs])
				await tx
					.delete(table)
					.where(
						and(
							eq(table.rs, scope.rs),
							eq(table.electionId, electionId),
							eq(table.psId, scope.psId),
							eq(table.votetypeId, votetypeId)
						)
					);
			if (!reported) return;
			// In one statement: the ids keep the order of the ballot, which updateCandidates relies on.
			if (results.length > 0)
				await tx
					.insert(electionResult)
					.values(
						results.map((r) => ({
							...scope,
							partyId: r.partyId,
							voteCount: numToStr(r.voteCount),
							votePercent: numToStr(r.votePercent),
							candidateName: r.candidateName
						}))
					)
					.onConflictDoNothing();
			await tx.insert(electionResultPs).values({
				...scope,
				votesEligible: numToStr(metadata.votesEligible),
				voters: numToStr(metadata.voters),
				invalidBallots: numToStr(metadata.invalidBallots),
				validBallots: numToStr(metadata.validBallots),
				votesCast: numToStr(metadata.votesCast),
				turnout: numToStr(metadata.turnout),
				status: ps.status
			});
			const newParties = resultsParty.filter((p) => !partyKeys.has(key(p.partyId, votetypeId)));
			if (newParties.length > 0)
				await tx
					.insert(electionParty)
					.values(newParties.map((p) => ({ ...scope, psId: perStation ? ps.psId : null, ...p })))
					.onConflictDoNothing();
			for (const p of newParties) partyKeys.add(key(p.partyId, votetypeId));
		});
	};

	const tickEvery = progressEvery(open.length);
	for (const [j, { ps, votetypeIds }] of open.entries()) {
		// A single city (e.g. Stuttgart) can have hundreds of polling stations, each requiring its own
		// HTTP request — without this, the admin UI's progress log would show nothing but the initial
		// "Ergebnisse abrufen" line for however long that takes. The periodic text line is still
		// skipped for single-station cities (no value there), but the tick itself always fires, tagged
		// with `slot` so every active worker's bar stays in the same spot (see pollingStations.ts).
		if (open.length > 1 && j > 0 && j % 25 === 0) {
			log(`${cityLabel}: Wahlbezirk ${j}/${open.length} verarbeitet`);
		}
		if (j % tickEvery === 0 || j === open.length - 1) {
			log('', {
				level: 'station',
				index: j + 1,
				total: open.length,
				label: `${cityLabel}: Wahlbezirk ${j + 1}/${open.length}`,
				rs: city.rs,
				slot
			});
		}
		for (const votetypeId of votetypeIds) {
			const result = await getResultsSinglePs(db, {
				psId: ps.psId,
				isPostalGuess: ps.isPostal ?? false,
				ags: city.ags,
				electionId,
				date,
				votetypeId,
				rs: city.rs
			});
			if (result === 'unavailable') unavailable.push({ ps, votetypeId });
			else await store(ps, votetypeId, result);
		}
	}
	if (unavailable.length > 0) {
		const filled = await fillFromOpenData(
			db,
			{ rs: city.rs, ags: city.ags, electionId, date },
			unavailable,
			store
		);
		if (filled > 0) log(`${cityLabel}: ${filled} Ergebnisse aus den offenen Daten übernommen`);
		if (filled < unavailable.length)
			log(
				`${cityLabel}: ${unavailable.length - filled} Ergebnisse nicht verfügbar, überspringe`,
				undefined,
				'warn'
			);
	}
	if (waiting > 0) log(`${cityLabel}: ${waiting} Ergebnisse noch nicht gemeldet`);
	return open.length;
}

/** Stores what the Gemeinde's open data has for stations without a result of their own; returns for how
 * many of them. Checked against the stations that do have one, see `readStationCsv`. */
async function fillFromOpenData(
	db: Db,
	election: { rs: number; ags: number; electionId: number; date: string },
	missing: { ps: typeof pollingStations.$inferSelect; votetypeId: number }[],
	store: (
		ps: typeof pollingStations.$inferSelect,
		votetypeId: number,
		result: StationResult
	) => Promise<void>
): Promise<number> {
	const { rs, ags, electionId, date } = election;
	const [{ name }] = await db
		.select({ name: elections.electionName })
		.from(elections)
		.where(and(eq(elections.rs, rs), eq(elections.electionId, electionId)));
	const csv = await fetchStationCsv(ags, date, name ?? '');
	if (!csv) return 0;

	let filled = 0;
	for (const votetypeId of new Set(missing.map((x) => x.votetypeId))) {
		const ofVote = <
			T extends typeof electionParty | typeof electionResult | typeof electionResultPs
		>(
			t: T
		) => and(eq(t.rs, rs), eq(t.electionId, electionId), eq(t.votetypeId, votetypeId));
		const parties = await db.select().from(electionParty).where(ofVote(electionParty));
		const partyNames = new Map(parties.map((p) => [p.partyId, p.name]));
		const rows = await db
			.select()
			.from(electionResult)
			.where(ofVote(electionResult))
			.orderBy(electionResult.partyId);
		// Votes for single candidates of a list: the CSV has only the lists.
		if (rows.some((r) => r.candidateName !== partyNames.get(r.partyId))) continue;

		const wanted = new Map(
			missing.filter((x) => x.votetypeId === votetypeId).map(({ ps }) => [ps.name ?? '', ps])
		);
		const known = (
			await db
				.select({ ps: pollingStations, figures: electionResultPs })
				.from(electionResultPs)
				.innerJoin(
					pollingStations,
					and(
						eq(pollingStations.rs, electionResultPs.rs),
						eq(pollingStations.electionId, electionResultPs.electionId),
						eq(pollingStations.psId, electionResultPs.psId)
					)
				)
				.where(ofVote(electionResultPs))
		)
			.filter(({ ps, figures }) => hasFigures(figures) && !wanted.has(ps.name ?? ''))
			.map(({ ps, figures }): StationVotes => ({
				name: ps.name ?? '',
				voters: Number(figures.voters),
				validBallots: Number(figures.validBallots),
				votes: new Map(
					rows.filter((r) => r.psId === ps.psId).map((r) => [r.partyId, Number(r.voteCount)])
				)
			}));
		const found = readStationCsv(csv, votetypeId, [...partyNames.keys()], known, [
			...wanted.keys()
		]);
		for (const r of found ?? []) {
			await store(wanted.get(r.name)!, votetypeId, {
				results: [...r.votes].map(([partyId, votes]) => ({
					partyId,
					voteCount: votes,
					votePercent: r.validBallots ? (votes / r.validBallots) * 100 : null,
					candidateName: partyNames.get(partyId) ?? ''
				})),
				resultsParty: [],
				metadata: {
					votesEligible: r.votesEligible,
					voters: r.voters,
					invalidBallots: r.invalidBallots,
					validBallots: r.validBallots,
					votesCast: r.validBallots,
					turnout: r.votesEligible ? (r.voters / r.votesEligible) * 100 : null
				}
			});
			filled++;
		}
	}
	return filled;
}

const hasFigures = (r: {
	voters: string | number | null;
	validBallots: string | number | null;
}): boolean => Number(r.voters ?? 0) > 0 || Number(r.validBallots ?? 0) > 0;

/**
 * Called with a Gemeinde's first own result: what importKreisOpenData stored for it until then has to
 * go, or its votes would count twice — and the parties, whose numbers mean something else there. That
 * may be filed under the Landkreis's election id instead of the Gemeinde's. Returns whether it was
 * under `electionId` itself.
 */
async function dropOpenDataResult(
	tx: Db,
	rs: number,
	electionId: number,
	electionTypeId: number,
	date: string
): Promise<boolean> {
	const imported = await tx
		.select({ electionId: elections.electionId })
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
				eq(elections.rs, rs),
				eq(elections.date, date),
				eq(elections.electionType, electionTypeId),
				eq(pollingStations.psId, OPEN_DATA_PS_ID)
			)
		);
	let same = false;
	for (const e of imported) {
		if (e.electionId === electionId) {
			same = true;
			for (const table of [electionPartyFamily, electionResult, electionResultPs, electionParty])
				await tx.execute(
					sql`DELETE FROM ${table} WHERE rs = ${rs} AND election_id = ${electionId}`
				);
			await tx
				.delete(pollingStations)
				.where(
					and(
						eq(pollingStations.rs, rs),
						eq(pollingStations.electionId, electionId),
						eq(pollingStations.psId, OPEN_DATA_PS_ID)
					)
				);
		} else {
			await deleteElection(tx, rs, e.electionId);
			for (const table of [electionsVotetypes, elections])
				await tx.execute(
					sql`DELETE FROM ${table} WHERE rs = ${rs} AND election_id = ${e.electionId}`
				);
		}
	}
	return same;
}

/**
 * Some Gemeinden count their Gemeinderat ballots centrally: one station carries the whole Gemeinde's
 * result, and every other station only reports its turnout, with 0 valid ballots and all voters
 * listed as invalid (e.g. Dettingen an der Erms 2019). Summed as-is, those placeholders double-count
 * Wahlberechtigte/Wähler and inflate the invalid share, so their counts are zeroed here. The rows
 * themselves stay, since the "already complete" checks in getResultsCity compare row counts.
 *
 * `voters >= 10` keeps genuine tiny stations (a postal district with one invalid ballot) untouched —
 * a real station where every one of 10+ ballots is invalid doesn't happen.
 */
export async function neutralizeCentralCountPlaceholders(
	db: Db,
	date: string,
	electionTypeId: number,
	log: Logger
) {
	const updated = await db.execute(sql`
		UPDATE ${electionResultPs} p
		SET votes_eligible = 0, voters = 0, invalid_ballots = 0, turnout = NULL
		FROM ${elections} e
		WHERE e.election_id = p.election_id AND e.rs = p.rs
			AND e.date = ${date} AND e.election_type = ${electionTypeId}
			AND coalesce(p.valid_ballots, 0) = 0 AND p.voters >= 10 AND p.invalid_ballots = p.voters
			AND EXISTS (
				SELECT 1 FROM ${electionResultPs} s
				WHERE s.rs = p.rs AND s.election_id = p.election_id
					AND s.votetype_id = p.votetype_id AND s.valid_ballots > 0
			)
		RETURNING p.rs
	`);
	if (updated.length) {
		log(`${updated.length} Platzhalter-Wahlbezirke (zentrale Auszählung) neutralisiert`);
	}
}

/**
 * A Gemeinde split across Wahlkreise has one Erststimme ballot per Wahlkreis, each numbered on its
 * own, but `election_party` keeps one row per party_id (from the first station). Where the ballots
 * differ, the same party_id means different parties in the two Wahlkreise (Stuttgart, Bundestag
 * 2021: 11 is MLPD in Stuttgart I and dieBasis in Stuttgart II), so every join on party_id put the
 * other Wahlkreis's votes under the wrong party. This renumbers such result rows to the party_id of
 * the party their own label ("Nachname, Partei") names, adding an `election_party` row for a party
 * that is only on the other ballot. Labels without ", " (party-only open-data imports) are left alone.
 */
export function unifyPartyIds(db: Db, date: string, electionTypeId: number, log: Logger) {
	return inTransaction(db, (tx) => renumberParties(tx, date, electionTypeId, log));
}

async function renumberParties(db: Db, date: string, electionTypeId: number, log: Logger) {
	const scope = sql`
		FROM ${electionResult} r
		JOIN ${elections} e ON e.election_id = r.election_id AND e.rs = r.rs
			AND e.date = ${date} AND e.election_type = ${electionTypeId}
		JOIN ${electionParty} ep ON ep.rs = r.rs AND ep.election_id = r.election_id
			AND ep.votetype_id = r.votetype_id AND ep.party_id = r.party_id
		WHERE r.candidate_name LIKE '%, %' AND ep.name LIKE '%, %'
			AND regexp_replace(r.candidate_name, '^.*, ', '') <> regexp_replace(ep.name, '^.*, ', '')`;

	await db.execute(sql`
		WITH missing AS (
			SELECT r.rs, r.election_id, r.votetype_id,
				regexp_replace(r.candidate_name, '^.*, ', '') AS party, min(r.candidate_name) AS name
			${scope}
				AND NOT EXISTS (
					SELECT 1 FROM ${electionParty} o
					WHERE o.rs = r.rs AND o.election_id = r.election_id AND o.votetype_id = r.votetype_id
						AND regexp_replace(o.name, '^.*, ', '') = regexp_replace(r.candidate_name, '^.*, ', ''))
			GROUP BY 1, 2, 3, 4
		)
		INSERT INTO ${electionParty} (rs, election_id, votetype_id, party_id, name)
		SELECT m.rs, m.election_id, m.votetype_id,
			(SELECT max(party_id) FROM ${electionParty} o WHERE o.rs = m.rs
				AND o.election_id = m.election_id AND o.votetype_id = m.votetype_id)
				+ row_number() OVER (PARTITION BY m.rs, m.election_id, m.votetype_id ORDER BY m.party),
			m.name
		FROM missing m
	`);

	const updated = await db.execute(sql`
		UPDATE ${electionResult} u SET party_id = (
			SELECT min(o.party_id) FROM ${electionParty} o
			WHERE o.rs = u.rs AND o.election_id = u.election_id AND o.votetype_id = u.votetype_id
				AND regexp_replace(o.name, '^.*, ', '') = regexp_replace(u.candidate_name, '^.*, ', ''))
		WHERE u.id IN (SELECT r.id ${scope})
		RETURNING u.id
	`);
	if (updated.length) {
		log(
			`${updated.length} Ergebniszeilen auf die Partei-Nummer ihres Wahlkreis-Stimmzettels umgestellt`
		);
	}
}
