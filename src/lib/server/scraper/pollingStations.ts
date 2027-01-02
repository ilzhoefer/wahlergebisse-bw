import { and, eq, sql } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { pollingStations } from '#lib/server/db/schema.ts';
import {
	BASE,
	padAgs,
	formatDateForUrl,
	fetchWithFallback,
	fallbackOnContentNull,
	fallbackOnNotOk,
	progressEvery,
	runWithConcurrency,
	DEFAULT_PARALLEL,
	type Logger
} from './client';
import { dropUnusedElections, ownElections } from './ownElections';

type Db = typeof DbType;

interface UebersichtResponse {
	tabelle: {
		zeilen: {
			label: string;
			statusString?: string;
			link?: { id: string };
		}[];
	};
}

interface WahlraumResponse {
	strasse_hnr?: string;
	plz_ort?: string;
	barrierefrei?: string;
}

/** Port of get_polling_station_election_city. A station already stored only has its counting status
 * brought up to date, which tells getResultsCity whether to fetch its result again. */
export async function getPollingStationElectionCity(
	db: Db,
	params: {
		electionId: number;
		ags: number;
		rs: number;
		date: string;
		cityLabel: string;
		slot: number;
	},
	log: Logger
) {
	const { electionId, ags, rs, date, cityLabel, slot } = params;
	const dateStr = formatDateForUrl(date);
	const agsStr = padAgs(ags);

	const { content } = await fetchWithFallback<UebersichtResponse>(
		`${BASE}/wahltermin-${dateStr}/${agsStr}/daten/api/wahl_${electionId}/uebersicht_ebene_6_0.json`,
		`${BASE}/wahltermin-${dateStr}/${agsStr}/api/praesentation/wahl_${electionId}/uebersicht_ebene_6_0.json`,
		fallbackOnContentNull
	);
	const wahlbezirke = content?.tabelle?.zeilen;
	if (!Array.isArray(wahlbezirke)) {
		log(`Fehler beim Abrufen der Wahlbezirke für rs=${rs}`, undefined, 'warn');
		return;
	}

	const existing = new Map(
		(
			await db
				.select({ psId: pollingStations.psId, status: pollingStations.status })
				.from(pollingStations)
				.where(and(eq(pollingStations.rs, rs), eq(pollingStations.electionId, electionId)))
		).map((p) => [p.psId, p.status])
	);

	const tickEvery = progressEvery(wahlbezirke.length);
	for (const [i, wahlbezirk] of wahlbezirke.entries()) {
		// Same rationale as the periodic log in results.ts: a large city's polling-station overview can
		// have hundreds of entries, each needing its own metadata request. The progress tick is throttled
		// separately (and more finely) than the text log line so the bar still feels live without
		// flooding the SSE stream or the persisted log. The periodic text line is still skipped for a
		// single-station city (no value there), but the tick itself always fires — tagged with `slot` (the
		// concurrency worker's stable position, see ProgressState.stations) so every active worker keeps
		// showing *something* in the same spot, rather than the bar count/order shifting as different
		// cities happen to have more than one station at any given moment.
		if (wahlbezirke.length > 1 && i > 0 && i % 25 === 0) {
			log(`${cityLabel}: Wahlbezirk ${i}/${wahlbezirke.length} verarbeitet`);
		}
		if (i % tickEvery === 0 || i === wahlbezirke.length - 1) {
			log('', {
				level: 'station',
				index: i + 1,
				total: wahlbezirke.length,
				label: `${cityLabel}: Wahlbezirk ${i + 1}/${wahlbezirke.length}`,
				rs,
				slot
			});
		}
		const match = wahlbezirk.link ? /[^_]+$/.exec(wahlbezirk.link.id) : null;
		const psId = match ? Number(match[0]) : NaN;
		if (!Number.isFinite(psId)) continue;
		const status = wahlbezirk.statusString ?? '';
		if (existing.has(psId)) {
			if (status !== existing.get(psId))
				await db
					.update(pollingStations)
					.set({ status })
					.where(
						and(
							eq(pollingStations.rs, rs),
							eq(pollingStations.electionId, electionId),
							eq(pollingStations.psId, psId)
						)
					);
			continue;
		}

		const { status: metaStatus, content: meta } = await fetchWithFallback<WahlraumResponse>(
			`${BASE}/wahltermin-${dateStr}/${agsStr}/daten/api/wahlraum_${psId}.json`,
			`${BASE}/wahltermin-${dateStr}/${agsStr}/api/praesentation/wahlraum_${psId}.json`,
			fallbackOnNotOk
		);

		const isPostal = metaStatus !== 200;
		const address = isPostal ? null : `${meta?.strasse_hnr ?? ''} ${meta?.plz_ort ?? ''}`.trim();
		const description = isPostal ? null : (meta?.barrierefrei ?? null);

		await db
			.insert(pollingStations)
			.values({
				rs,
				psId,
				name: wahlbezirk.label,
				address,
				description,
				date,
				isPostal,
				electionId,
				status
			})
			.onConflictDoNothing();
	}
}

/**
 * Port of get_polling_stations_election. `date` is an ISO string here (the R original parses a
 * German-formatted date string; the admin form always supplies ISO, so no parsing is needed).
 *
 * `parallel` cities are processed concurrently (see `runWithConcurrency`); see `updateElectionDates`
 * for why progress ticks use a shared "started so far" counter rather than the cityList array position.
 */
export async function getPollingStationsElection(
	db: Db,
	cityList: { rs: number; ags: number; name: string | null }[],
	electionTypeId: number,
	date: string,
	log: Logger,
	parallel = DEFAULT_PARALLEL
) {
	await dropUnusedElections(db, date, electionTypeId, log);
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
			log(`[${position}/${cityList.length}] ${cityLabel}: Wahlbezirke abrufen`, {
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

			for (const { electionId } of own)
				await getPollingStationElectionCity(
					db,
					{ electionId, ags: city.ags, rs: city.rs, date, cityLabel, slot },
					log
				);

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

	// Belt-and-suspenders: any station with "Brief" in its name is postal, regardless of what the
	// per-station metadata call determined.
	await db.execute(
		sql`UPDATE ${pollingStations} SET is_postal = TRUE WHERE name LIKE '%Brief%' AND is_postal = FALSE`
	);
}
