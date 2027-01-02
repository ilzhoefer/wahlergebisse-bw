import { eq, sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import {
	elections,
	electionsVotetypes,
	electionType,
	pollingStations
} from '#lib/server/db/schema.ts';
import {
	BASE,
	padAgs,
	formatDateForUrl,
	fetchWithFallback,
	fallbackOnNotOk,
	runWithConcurrency,
	DEFAULT_PARALLEL,
	type Logger
} from './client';
import { OPEN_DATA_PS_ID } from './openDataStation';

type Db = typeof DbType;

interface TermineResponse {
	termine: { date: string }[];
}

interface TerminResponse {
	wahleintraege: {
		wahl: { id: number; titel: string };
		stimmentyp: { id: number; titel: string };
		gebiet_link?: { id: string };
	}[];
}

/** Parses a German dd.mm.yyyy date string to an ISO yyyy-mm-dd string. */
function parseGermanDate(value: string): string {
	const [day, month, year] = value.split('.');
	return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Port of get_election_dates. No fallback URL in the original — kept as-is. */
export async function getElectionDates(ags: number): Promise<string[]> {
	try {
		const res = await fetch(`${BASE}/${padAgs(ags)}/api/termine.json`);
		if (!res.ok) return [];
		const data = (await res.json()) as TermineResponse;
		return (data.termine ?? []).map((t) => parseGermanDate(t.date));
	} catch {
		// Network hiccups shouldn't take down a ~1100-city crawl — skip this city's dates, move on.
		return [];
	}
}

export interface ElectionIdRow {
	electionId: number;
	title: string;
	votetypeId: number;
	votetypeDescription: string;
	resultId: string | null;
}

/** Port of get_election_ids. Null if there is no termin.json; entries that don't name an election and its
 * votes (or a file without any entries) are left out with a warning instead of ending the crawl. */
export async function getElectionIds(
	ags: number,
	isoDate: string,
	log: Logger
): Promise<ElectionIdRow[] | null> {
	const dateStr = formatDateForUrl(isoDate);
	const agsStr = padAgs(ags);
	const { content } = await fetchWithFallback<TerminResponse>(
		`${BASE}/wahltermin-${dateStr}/${agsStr}/daten/api/termin.json`,
		`${BASE}/wahltermin-${dateStr}/${agsStr}/api/praesentation/termin.json`,
		fallbackOnNotOk
	);
	if (!content) return null;
	const entries = Array.isArray(content.wahleintraege) ? content.wahleintraege : [];
	const usable = entries.filter(
		(w) => Number.isInteger(w?.wahl?.id) && Number.isInteger(w.stimmentyp?.id)
	);
	if (usable.length === 0 || usable.length < entries.length)
		log(
			`${agsStr}: termin.json vom ${isoDate} enthält unlesbare oder keine Wahleinträge, überspringe diese`,
			undefined,
			'warn'
		);
	return usable.map((w) => ({
		electionId: w.wahl.id,
		title: w.wahl.titel,
		votetypeId: w.stimmentyp.id,
		votetypeDescription: w.stimmentyp.titel,
		resultId: w.gebiet_link?.id ?? null
	}));
}

/** Whether an `elections` row has real Wahlbezirke, not only the one the Kreis import makes up. */
const hasOwnStations = sql`EXISTS (SELECT 1 FROM ${pollingStations} p
	WHERE p.rs = ${elections.rs} AND p.election_id = ${elections.electionId}
		AND p.ps_id <> ${OPEN_DATA_PS_ID})`;

/**
 * Port of update_election_dates. Discovers election dates + IDs for every city and inserts into
 * `elections`/`elections_votetypes`. NOTE: unlike the R original (which drops `result_id` from the
 * `elections` insert entirely, even though it fetches it), this port includes it — see the Phase 3
 * plan's "findings" section: `get_elected_members` needs it and the omission looks like an oversight,
 * not an intentional behavior.
 *
 * Deviation from the R original: when crawling a single known `onlyDate`, a city that already has an
 * `elections` row for that date has nothing left to discover here, so its termine API call is skipped
 * entirely — unless one of them still has no result id: listed before its results were linked, or known
 * only from its Landkreis's open data. (Gemeinden imported from the html5 export, recognisable by their
 * stations, never get one and aren't asked again.) The R script (and the standalone "Termine aktualisieren" full-discovery call, which passes
 * no `onlyDate`) always re-fetches every city — appropriate there since it's actively looking for dates
 * it doesn't know about yet, but wasteful for a repeat crawl of an already-recorded date.
 *
 * `parallel` cities are processed concurrently (see `runWithConcurrency`) — the log's `[n/total]`
 * counter and each city's progress tick use a shared "cities started so far" counter rather than the
 * cityList array position, so it still climbs 1..total in order even though cities may finish out of
 * the order they started in.
 */
export async function updateElectionDates(
	db: Db,
	cityList: { rs: number; ags: number; name: string | null }[],
	log: Logger,
	onlyDate?: string,
	parallel = DEFAULT_PARALLEL
) {
	let alreadyRecorded: Set<number> | null = null;
	if (onlyDate) {
		const rows = await db
			.select({ rs: elections.rs })
			.from(elections)
			.where(eq(elections.date, onlyDate))
			.groupBy(elections.rs)
			.having(sql`bool_and(${elections.resultId} IS NOT NULL OR ${hasOwnStations})`);
		alreadyRecorded = new Set(rows.map((r) => r.rs));
	}

	let started = 0;
	let completed = 0;
	await runWithConcurrency(cityList, parallel, async (city) => {
		const cityLabel = city.name ?? String(city.rs);
		// `position` (this city's own start-order slot) is only for the readable log line — using it for
		// the progress tick's `index` too would make the bar jump backwards whenever a city with a lower
		// position finishes after later ones have already started (its stale, smaller `position` would
		// overwrite whatever higher number is currently shown). `completed`, incremented only on a
		// terminal (done/skipped) tick, is what actually counts "how many of `total` are finished" and can
		// only ever climb.
		const position = ++started;

		if (alreadyRecorded?.has(city.rs)) {
			log(
				`[${position}/${cityList.length}] ${cityLabel}: Wahltermin ${onlyDate} bereits vorhanden, überspringe`,
				{
					level: 'city',
					index: ++completed,
					total: cityList.length,
					label: cityLabel,
					rs: city.rs,
					cityStatus: 'skipped'
				}
			);
			return;
		}

		log(`[${position}/${cityList.length}] ${cityLabel}: Wahltermine abrufen`, {
			level: 'city',
			index: completed,
			total: cityList.length,
			label: cityLabel,
			rs: city.rs,
			cityStatus: 'in_progress'
		});
		let dates = await getElectionDates(city.ags);
		if (onlyDate) dates = dates.filter((d) => d === onlyDate);

		for (const date of dates) {
			const rows = await getElectionIds(city.ags, date, log);
			if (!rows || rows.length === 0) continue;

			const byElectionId = new Map<number, ElectionIdRow>();
			for (const row of rows) byElectionId.set(row.electionId, row);

			for (const row of byElectionId.values()) {
				await db
					.insert(elections)
					.values({
						electionId: row.electionId,
						electionName: row.title,
						rs: city.rs,
						date,
						resultId: row.resultId
					})
					// Fill in a result id first seen on a later run (e.g. found before the results were
					// linked) — but not where the Gemeinde's stations were imported: a null result_id on
					// such a row marks it as coming from the html5 export (see importHtml5OpenData).
					.onConflictDoUpdate({
						target: [elections.electionId, elections.rs],
						set: { resultId: row.resultId },
						setWhere: sql`${elections.resultId} IS NULL AND ${row.resultId}::text IS NOT NULL
							AND NOT ${hasOwnStations}`
					});
			}
			for (const row of rows) {
				await db
					.insert(electionsVotetypes)
					.values({
						rs: city.rs,
						electionId: row.electionId,
						votetypeId: row.votetypeId,
						votetypeDescription: row.votetypeDescription
					})
					.onConflictDoNothing();
			}
		}

		log('', {
			level: 'city',
			index: ++completed,
			total: cityList.length,
			label: cityLabel,
			rs: city.rs,
			cityStatus: 'done'
		});
	});
}

/** Port of update_election_type — one UPDATE per (type, pattern) pair, only touching still-NULL rows. */
async function updateElectionTypeByPattern(db: Db, type: number, pattern: string) {
	await db.execute(
		sql`UPDATE ${elections} SET election_type = ${type} WHERE election_name LIKE ${'%' + pattern + '%'} AND election_type IS NULL`
	);
}

/**
 * Port of set_election_type. The cascade's exact ordering and cumulative "only touch still-unclassified
 * rows" behavior is load-bearing — see the Phase 3 plan's findings. Type IDs are looked up by
 * description at runtime, exactly like the R original — never hardcoded.
 *
 * One deliberate deviation from the R original: the `Neuwahl`/`Stichwahl` overrides below map to
 * `Bürgermeisterwahl`, not `Gemeinderatswahl` as in `new_data_functions.R`. Baden-Württemberg's
 * Gemeinderatswahl is proportional and never has a runoff or standalone repeat vote — every bare
 * "Neuwahl"/"Stichwahl" election name (no other qualifier) found in the live data turned out to be a
 * companion `elections` row, same `rs`+`date`, for an election already correctly named
 * "Bürgermeisterwahl"/"Oberbürgermeisterwahl" — i.e. a second-round or repeat mayoral election that the
 * source API just didn't bother re-labelling. The R original's mapping was a pre-existing bug, not an
 * intentional choice; see the investigation that found it for the full evidence.
 */
export async function setElectionType(db: Db, log: Logger) {
	const types = await db.select().from(electionType);

	for (const t of types) {
		if (t.electionDescription === null) continue;
		let pattern = t.electionDescription;
		log(`Wahlart-Muster "${pattern}" (Typ ${t.electionType}) anwenden`);
		await updateElectionTypeByPattern(db, t.electionType, pattern);

		pattern = pattern.replaceAll('swahl', '').replaceAll('wahl', '');
		await updateElectionTypeByPattern(db, t.electionType, pattern);

		pattern = pattern.replaceAll('srat', '');
		await updateElectionTypeByPattern(db, t.electionType, pattern);
	}

	const typeIdFor = (description: string) =>
		types.find((t) => t.electionDescription === description)?.electionType;

	const overrides: [pattern: string, description: string][] = [
		['RV Stuttgart', 'Regionalwahl'],
		['Stadtratswahl', 'Gemeinderatswahl'],
		['Kommunalwahl', 'Gemeinderatswahl'],
		['Oberbürgermeister', 'Bürgermeisterwahl'],
		['OB', 'Bürgermeisterwahl'],
		['BM', 'Bürgermeisterwahl'],
		// Must run before `Gemeind`/`GR` below — a bare "Stichwahl - Gemeinde X"/"Neuwahl - Gemeinde X"
		// (no other qualifier) would otherwise get claimed by `Gemeind` first (it's just the city's
		// administrative type, "Gemeinde" vs "Stadt", not a signal about election type at all) before ever
		// reaching these two.
		['Neuwahl', 'Bürgermeisterwahl'],
		['Stichwahl', 'Bürgermeisterwahl'],
		['Kreisräte', 'Kreistagswahl'],
		['OR', 'Ortschaftsratswahl'],
		['Bezirksbeirat', 'Ortschaftsratswahl'],
		['Gemeind', 'Gemeinderatswahl'],
		['GR', 'Gemeinderatswahl'],
		['Orts', 'Ortschaftsratswahl']
	];
	for (const [pattern, description] of overrides) {
		const type = typeIdFor(description);
		if (type !== undefined) await updateElectionTypeByPattern(db, type, pattern);
	}

	// An Ortschaft's election is sometimes named after the place only ("Musterdorf - Musterdorf"). What is
	// left on the day of a Gemeinderatswahl and has no other kind of vote in its name is one of those.
	const [ortschaft, gemeinderat] = ['Ortschaftsratswahl', 'Gemeinderatswahl'].map(typeIdFor);
	if (ortschaft !== undefined && gemeinderat !== undefined) {
		await db.execute(sql`
			UPDATE ${elections} e SET election_type = ${ortschaft}
			WHERE e.election_type IS NULL
				AND regexp_replace(e.election_name, ' - [^-]*$', '')
					!~* '(wahl|rat|rät|entscheid|abstimm|befrag|anhörung|test)'
				AND EXISTS (SELECT 1 FROM ${elections} g
					WHERE g.rs = e.rs AND g.date = e.date AND g.election_type = ${gemeinderat})
		`);
	}

	// Ganz am Ende den Rest auf "Andere" setzen — equivalent to the R original's `LIKE '%%%'` catch-all
	// (also matches everything), written directly instead of replicating the LIKE-hack literally.
	const other = typeIdFor('Andere');
	if (other !== undefined) {
		await db.execute(
			sql`UPDATE ${elections} SET election_type = ${other} WHERE election_type IS NULL`
		);
	}
	log('Wahlarten zugeordnet');
}
