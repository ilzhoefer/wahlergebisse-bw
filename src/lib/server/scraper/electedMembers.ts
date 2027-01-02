import { and, eq } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { electionParty, electionElectedCandidates } from '#lib/server/db/schema.ts';
import {
	BASE,
	padAgs,
	formatDateForUrl,
	fetchWithFallback,
	fallbackOnNotFound,
	runWithConcurrency,
	DEFAULT_PARALLEL,
	type Logger
} from './client';
import { ownElections, type OwnElection } from './ownElections';
import { inTransaction } from './transaction';

type Db = typeof DbType;

interface SitzeResponse {
	Komponente?: {
		sitze?: {
			tabelle: {
				ueberschriften: string[];
				zeilen: string[][];
			};
		};
	};
}

/**
 * Port of `get_elected_members`. Uses `elections.result_id` (the Votemanager result ID) to build the
 * seats-table URL — this only works because `updateElectionDates` (unlike the R original) actually
 * persists `result_id`, see the Phase 3 plan findings.
 *
 * A seat table replaces the members stored for its election, so nobody who has lost or given up the seat
 * stays. Where none can be fetched, what is stored is kept.
 *
 * `parallel` cities are processed concurrently (see `runWithConcurrency`); see `updateElectionDates`
 * for why progress ticks use a shared "started so far" counter rather than the cityList array position.
 */
export async function getElectedMembers(
	db: Db,
	cityList: { rs: number; ags: number; name: string | null }[],
	date: string,
	electionTypeId: number,
	log: Logger,
	parallel = DEFAULT_PARALLEL
) {
	const electionsByRs = await ownElections(db, date, electionTypeId);
	let started = 0;
	let completed = 0;
	await runWithConcurrency(cityList, parallel, async (city) => {
		const cityLabel = city.name ?? String(city.rs);
		// See updateElectionDates for why `position` (log text only) and `completed` (the progress tick's
		// index) are kept separate — reusing `position` for both would make the bar jump backwards
		// whenever an earlier-started city finishes after later ones have already begun.
		const position = ++started;
		const citySkip = (message: string) =>
			log(
				message,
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

		log(`[${position}/${cityList.length}] ${cityLabel}: gewählte Mitglieder abrufen`, {
			level: 'city',
			index: completed,
			total: cityList.length,
			label: cityLabel,
			rs: city.rs,
			cityStatus: 'in_progress'
		});

		const own = electionsByRs.get(city.rs) ?? [];
		if (own.length === 0) {
			citySkip(`${cityLabel}: keine passende Wahl gefunden, überspringe`);
			return;
		}
		let stored = 0;
		for (const election of own)
			if (await updateMembers(db, city, election, date, electionTypeId)) stored++;
		if (stored === 0) {
			citySkip(`${cityLabel}: keine Sitzdaten verfügbar, überspringe`);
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
	});
}

/** Whether the election has a seat table, which then is what's stored. */
async function updateMembers(
	db: Db,
	city: { rs: number; ags: number },
	{ electionId, resultId }: OwnElection,
	date: string,
	electionTypeId: number
): Promise<boolean> {
	const base = `${BASE}/wahltermin-${formatDateForUrl(date)}/${padAgs(city.ags)}`;
	const { content } = await fetchWithFallback<SitzeResponse>(
		`${base}/daten/api/wahl_${electionId}/ergebnis_${resultId}_0.json`,
		`${base}/api/praesentation/wahl_${electionId}/ergebnis_${resultId}_0.json`,
		fallbackOnNotFound
	);
	const seats = content?.Komponente?.sitze?.tabelle;
	if (!seats?.zeilen?.length) return false;

	const relevantParties = await db
		.select({ name: electionParty.name, partyId: electionParty.partyId })
		.from(electionParty)
		.where(and(eq(electionParty.rs, city.rs), eq(electionParty.electionId, electionId)))
		.orderBy(electionParty.partyId);

	const column = (name: string) => seats.ueberschriften.indexOf(name);
	const [listIdx, nameIdx, mandateIdx] = [
		column('Wahlvorschlag'),
		column('Bewerber'),
		column('Mandat')
	];
	const members = seats.zeilen
		.filter((cells) => cells[nameIdx])
		.map((cells) => ({
			rs: city.rs,
			electionType: electionTypeId,
			date,
			electionId,
			// Matches only on name, like the R original's `left_join(by = "Wahlvorschlag" == "name")` — if
			// several election_party rows share a name (e.g. across votetypes/polling stations), the first
			// match wins rather than fanning out into duplicate candidate rows.
			partyId: relevantParties.find((p) => p.name === cells[listIdx])?.partyId ?? null,
			name: cells[nameIdx],
			mandateType: cells[mandateIdx]?.replaceAll('Gewählt', 'Direktmandat') ?? null
		}));
	if (members.length === 0) return false;

	await inTransaction(db, async (tx) => {
		await tx
			.delete(electionElectedCandidates)
			.where(
				and(
					eq(electionElectedCandidates.rs, city.rs),
					eq(electionElectedCandidates.electionId, electionId)
				)
			);
		await tx.insert(electionElectedCandidates).values(members).onConflictDoNothing();
	});
	return true;
}
