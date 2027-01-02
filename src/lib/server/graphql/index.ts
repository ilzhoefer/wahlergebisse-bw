import { rumble, type Driver } from '@m1212e/rumble';
import { RumbleError } from '@m1212e/rumble/error';
import { db } from '#lib/server/db/index.ts';
import {
	getElectionTypes,
	getAllElectionDates,
	getParties,
	getMapInformation,
	getMapInformationPs,
	getRegionBreakdowns,
	getGemeindenWithData,
	possibleMapModes,
	searchCandidates,
	getCandidateResults,
	type MapMode,
	type MapInformationMode,
	type BreakdownGrain
} from '#lib/server/map/queries.ts';
import type { Ballots } from '#lib/server/map/ballots.ts';
import { memo } from '#lib/server/queryCache.ts';
import {
	getWahlkreisGemeinden,
	getWahlkreisMandates,
	getWahlkreisBezirke
} from '#lib/server/map/mandates.ts';
import { turnoutColorScale, partyColorScale, diffColorScale } from '#lib/map/colors.ts';

/** The map sends at most every Gemeinde (~1100); the lists also become memo keys, so bound them. */
const MAX_RS = 2000;
function checkRs<T>(rs: readonly T[] | null | undefined) {
	if (rs && rs.length > MAX_RS) throw new RumbleError(`rs: at most ${MAX_RS} entries`);
}

function ballotsOf(value: string | null | undefined): Ballots | undefined {
	if (value == null) return undefined;
	if (value !== 'urne' && value !== 'brief') throw new RumbleError("ballots: 'urne' or 'brief'");
	return value;
}

/**
 * rumble only knows node-postgres; this lets it read through the app's postgres.js pool. No field here
 * does so yet. Guarded writes and transactions would also need `begin` (see rumble's `Driver` type).
 */
const driver: Driver = {
	query: async (query, params, returning) => {
		const rows = await db.$client.unsafe(query, params as never[]).values();
		return returning ? rows : rows.count;
	}
};

/*
 * Phase 1/2 data (map view, CSV export) is fully public — no abilities are defined here, and these
 * query fields are plain custom resolvers wrapping the existing hand-written Drizzle query functions
 * from src/lib/server/map/, not rumble's auto implementObject()/implementQuery() CRUD helpers.
 * Abilities (and rumble's auto helpers) become relevant starting with Phase 3's admin-only crawl
 * trigger.
 */
export const r = await rumble({
	db: { _: db._, $client: driver },
	// Asks the database at startup about indexes for rumble's own relation queries, which nothing here
	// uses; `bun run build` loads this module without a database.
	missingIndexWarnings: false
});

const ElectionTypeOptionRef = r.objectType('ElectionTypeOption', {
	fields: {
		electionType: 'Int',
		electionDescription: { type: 'String', nullable: true }
	}
});

const ElectionDateRef = r.objectType('ElectionDate', {
	fields: {
		electionType: { type: 'Int', nullable: true },
		date: { type: 'String', nullable: true }
	}
});

const MapModesRef = r.objectType('MapModes', {
	fields: { possibleModes: ['String'], selectedMode: 'String' }
});

const PartyOptionRef = r.objectType('PartyOption', {
	fields: {
		nameShort: { type: 'String', nullable: true },
		partyFamilyId: 'Int'
	}
});

const CandidateHitRef = r.objectType('CandidateHit', {
	fields: {
		name: 'String',
		party: { type: 'String', nullable: true },
		// String: rs overflows GraphQL's 32-bit Int (see regionData's `rs` arg).
		rs: 'String',
		electionType: 'Int',
		date: 'String'
	}
});

const EligibleGemeindenRef = r.objectType('EligibleGemeinden', {
	fields: { rsList: ['String'] }
});

interface RegionItem {
	key: string;
	color: string | null;
	turnoutPercent?: number | null;
	votePercent?: number | null;
	partyName?: string | null;
	/** Strongest/second-strongest party: the families it counts for (several for a joint list). */
	families?: number[] | null;
	notCompeting?: boolean;
}

const RegionItemRef = r.objectType('RegionItem', {
	fields: {
		key: 'String',
		color: { type: 'String', nullable: true },
		turnoutPercent: { type: 'Float', nullable: true },
		votePercent: { type: 'Float', nullable: true },
		partyName: { type: 'String', nullable: true },
		families: { type: ['Int'], nullable: true },
		notCompeting: { type: 'Boolean', nullable: true }
	}
});

interface LegendEntry {
	name: string;
	color: string;
}

interface Legend {
	type: 'turnout' | 'party' | 'parties' | 'diff';
	min?: number;
	max?: number;
	partyName?: string;
	color?: string;
	entries?: LegendEntry[];
}

const LegendEntryRef = r.objectType('LegendEntry', {
	fields: { name: 'String', color: 'String' }
});

const LegendRef = r.objectType('Legend', {
	fields: {
		type: 'String',
		min: { type: 'Float', nullable: true },
		max: { type: 'Float', nullable: true },
		partyName: { type: 'String', nullable: true },
		color: { type: 'String', nullable: true },
		entries: { type: [LegendEntryRef], nullable: true }
	}
});

interface RegionData {
	keyField: 'rs' | 'ref' | 'awbezT';
	legend: Legend | null;
	items: RegionItem[];
}

const RegionDataRef = r.objectType('RegionData', {
	fields: {
		keyField: 'String',
		legend: { type: LegendRef, nullable: true },
		items: [RegionItemRef]
	}
});

const RegionBreakdownRowRef = r.objectType('RegionBreakdownRow', {
	fields: {
		partyName: { type: 'String', nullable: true },
		families: ['Int'],
		color: { type: 'String', nullable: true },
		votePercent: { type: 'Float', nullable: true },
		voteCount: { type: 'Int', nullable: true },
		seats: { type: 'Int', nullable: true },
		candidate: { type: 'String', nullable: true }
	}
});

const MandateDirectRef = r.objectType('MandateDirect', {
	fields: {
		name: { type: 'String', nullable: true },
		party: 'String',
		percent: { type: 'Float', nullable: true },
		seat: 'Boolean'
	}
});
const MandateListRef = r.objectType('MandateList', {
	fields: {
		name: 'String',
		party: 'String',
		listPlace: { type: 'Int', nullable: true }
	}
});
const WahlkreisMandatesRef = r.objectType('WahlkreisMandates', {
	fields: {
		districtId: 'String',
		direct: { type: MandateDirectRef, nullable: true },
		list: [MandateListRef],
		/** The Gemeinden (rs) this Wahlkreis covers — String: rs overflows GraphQL's Int. */
		rs: ['String'],
		/** Wahlbezirke in it of Gemeinden spanning several Wahlkreise (keyed as on the map). */
		bezirke: ['String']
	}
});

const CandidateResultRef = r.objectType('CandidateResult', {
	fields: { name: 'String', votes: 'Float', elected: 'Boolean' }
});

const RegionBreakdownRef = r.objectType('RegionBreakdown', {
	fields: {
		key: 'String',
		turnout: { type: 'Float', nullable: true },
		eligible: { type: 'Float', nullable: true },
		seatTotal: { type: 'Int', nullable: true },
		postalElsewhere: 'Boolean',
		stations: 'Int',
		stationsMissing: 'Int',
		rows: [RegionBreakdownRowRef]
	}
});

/** Kartenansicht's `mapMode` argument convention (`MapMode`, the map's display-resolution level) maps
 * 1:1 onto `getRegionBreakdowns`' `grain` — same five values, just cased differently. */
function grainOf(mapMode: MapMode): BreakdownGrain {
	switch (mapMode) {
		case 'Regierungsbezirk':
			return 'regierungsbezirk';
		case 'Kreis':
			return 'kreis';
		case 'Gemeinde':
			return 'gemeinde';
		case 'Wahlkreis':
			return 'wahlkreis';
		case 'Wahlbezirk':
			return 'wahlbezirk';
	}
}

r.queryField('electionTypes', {
	type: [ElectionTypeOptionRef],
	resolve: async () => {
		const rows = await getElectionTypes(db);
		return rows.filter((r) => r.electionType !== null) as {
			electionType: number;
			electionDescription: string | null;
		}[];
	}
});

r.queryField('allElectionDates', {
	type: [ElectionDateRef],
	resolve: () => getAllElectionDates(db)
});

r.queryField('mapModes', {
	type: MapModesRef,
	args: { electionType: 'Int' },
	resolve: ({ args }) => possibleMapModes(args.electionType)
});

r.queryField('parties', {
	type: [PartyOptionRef],
	args: {
		electionType: 'Int',
		date: 'String'
	},
	resolve: ({ args }) => memo('parties', args, () => getParties(db, args.date, args.electionType))
});

// Not memoized on purpose: every keystroke is a new key and would evict map queries from the
// FIFO-capped cache (queryCache.ts), while this query itself is cheap (~17k indexed rows).
// Static per-election files (see mandates.ts), plus each Wahlkreis's Gemeinden.
r.queryField('wahlkreisMandates', {
	type: [WahlkreisMandatesRef],
	args: {
		date: 'String',
		electionType: 'Int'
	},
	resolve: async ({ args }) => {
		const [gemeinden, bezirke] = await Promise.all([
			memo('wahlkreisGemeinden', args, () =>
				getWahlkreisGemeinden(db, args.electionType, args.date)
			),
			memo('wahlkreisBezirke', args, () => getWahlkreisBezirke(db, args.electionType, args.date))
		]);
		return getWahlkreisMandates(args.date).map((m) => ({
			...m,
			rs: gemeinden.get(m.districtId) ?? [],
			bezirke: bezirke.get(m.districtId) ?? []
		}));
	}
});

// One list's candidates in one Gemeinde (or Stuttgart Wahlbezirk) — the panel's party-row
// expansion for Gemeinderats-/Kreistagswahl. rs is String: it overflows GraphQL's 32-bit Int.
r.queryField('candidateResults', {
	type: [CandidateResultRef],
	args: {
		electionType: 'Int',
		date: 'String',
		rs: 'String',
		party: 'String',
		station: { type: 'String', nullable: true }
	},
	resolve: ({ args }) =>
		memo('candidateResults', args, () =>
			getCandidateResults(db, {
				electionType: args.electionType,
				date: args.date,
				rs: Number(args.rs),
				party: args.party,
				station: args.station ?? undefined
			})
		)
});

r.queryField('searchCandidates', {
	type: [CandidateHitRef],
	args: { q: 'String' },
	resolve: ({ args }) =>
		args.q.trim().length < 3
			? []
			: searchCandidates(db, args.q.slice(0, 100)).then((hits) =>
					hits.map((hit) => ({ ...hit, rs: String(hit.rs) }))
				)
});

// rsList is String, not Int: `rs` values (up to 12 digits) overflow GraphQL's 32-bit Int — mirrors
// regionBreakdowns'/regionData's own `rs`. Only meaningfully differs from "every Gemeinde" for
// Regionalwahl (Region Stuttgart only) — see getGemeindenWithData's doc comment.
r.queryField('eligibleGemeinden', {
	type: EligibleGemeindenRef,
	args: {
		electionType: 'Int',
		date: 'String'
	},
	resolve: ({ args }) =>
		memo('eligibleGemeinden', args, () =>
			getGemeindenWithData(db, args.electionType, args.date).then((rsList) => ({
				rsList: rsList.map(String)
			}))
		)
});

r.queryField('regionData', {
	type: RegionDataRef,
	args: {
		electionType: 'Int',
		date: 'String',
		mapMode: 'String',
		mapInformation: 'String',
		party: { type: 'String', nullable: true },
		voteType: { type: 'String', nullable: true },
		// String, not Int: `rs` values (up to 12 digits) overflow GraphQL's 32-bit Int — mirrors
		// regionBreakdowns' own `rs` arg. Scopes the colour scale's min/max to what's actually
		// rendered right now (see MapInformationParams.selectedRsList's doc comment).
		rs: { type: ['String'], nullable: true },
		// 'urne' or 'brief': only votes cast at the polling station or by post (Hochburg only).
		ballots: { type: 'String', nullable: true }
	},
	resolve: ({ args }) => {
		checkRs(args.rs);
		return memo('regionData', args, () => resolveRegionData(args));
	}
});

r.queryField('regionBreakdowns', {
	type: [RegionBreakdownRef],
	args: {
		electionType: 'Int',
		date: 'String',
		mapMode: 'String',
		// String, not Int: `rs` values (up to 12 digits) overflow GraphQL's 32-bit Int.
		rs: { type: ['String'], nullable: true },
		voteType: { type: 'String', nullable: true },
		// See regionData.
		ballots: { type: 'String', nullable: true }
	},
	resolve: ({ args }) => {
		checkRs(args.rs);
		return memo('regionBreakdowns', args, () =>
			getRegionBreakdowns(db, {
				grain: grainOf(args.mapMode as MapMode),
				rsList: args.rs?.filter((r): r is string => r !== null).map(Number),
				electionType: args.electionType,
				date: args.date,
				voteType: (args.voteType as '0' | '1' | null) ?? undefined,
				ballots: ballotsOf(args.ballots)
			}).then((rows) =>
				rows.map((row) => ({
					...row,
					postalElsewhere: row.postalElsewhere ?? false,
					stations: row.stations ?? 0,
					stationsMissing: row.stationsMissing ?? 0,
					rows: row.rows.map((r) => ({ ...r, families: r.families ?? [] }))
				}))
			)
		);
	}
});

interface RegionDataArgs {
	electionType: number;
	date: string;
	mapMode: string;
	mapInformation: string;
	party?: string | null;
	voteType?: string | null;
	rs?: (string | null)[] | null;
	ballots?: string | null;
}

async function resolveRegionData(args: RegionDataArgs) {
	const mapMode = args.mapMode as MapMode;
	const mapInformation = args.mapInformation as MapInformationMode;
	const selectedParty = args.party ?? undefined;
	const selectedRsList = args.rs?.filter((r): r is string => r !== null).map(Number);
	const votetypeFilter =
		(args.electionType === 2 || args.electionType === 3) &&
		args.voteType !== null &&
		args.voteType !== undefined
			? Number(args.voteType)
			: null;

	if (mapMode === 'Wahlbezirk') {
		const rows = await getMapInformationPs(db, {
			selectedMapInformation: mapInformation,
			selectedElectionType: args.electionType,
			selectedDate: args.date,
			selectedParty
		});
		const filtered =
			votetypeFilter === null ? rows : rows.filter((r) => r.votetypeId === votetypeFilter);
		return buildResponse(
			'awbezT',
			mapInformation,
			filtered,
			(r) => r.name?.split(' ')[0] ?? null,
			selectedParty
		);
	}

	const rows = await getMapInformation(db, {
		selectedMapInformation: mapInformation,
		selectedMapMode: mapMode,
		selectedElectionType: args.electionType,
		selectedDate: args.date,
		selectedParty,
		selectedRsList,
		selectedBallots: ballotsOf(args.ballots)
	});
	const filtered =
		votetypeFilter === null ? rows : rows.filter((r) => r.votetypeId === votetypeFilter);
	const keyField = mapMode === 'Wahlkreis' ? 'ref' : 'rs';
	const keyOf = (r: (typeof filtered)[number]) =>
		'districtId' in r ? String(r.districtId) : 'rs' in r ? String(r.rs) : null;
	return buildResponse(keyField, mapInformation, filtered, keyOf, selectedParty);
}

interface Row {
	turnout?: string | null;
	votePercent?: string | null;
	color?: string | null;
	nameShort?: string | null;
	partyFamilyId?: number;
	families?: number[];
	votetypeId?: number;
}

/**
 * Mirrors the color/legend computation from the REST region-data endpoint (being replaced by this
 * GraphQL query, removed once the client migrates over — see the rumble migration plan).
 */
function buildResponse<T extends Row>(
	keyField: 'rs' | 'ref' | 'awbezT',
	mapInformation: MapInformationMode,
	rows: T[],
	keyOf: (r: T) => string | null,
	selectedParty: string | undefined
): RegionData {
	if (mapInformation === 'Wahlbeteiligung') {
		const values = rows
			.map((r) => (r.turnout === null || r.turnout === undefined ? null : Number(r.turnout) * 100))
			.filter((v): v is number => v !== null);
		const scale = turnoutColorScale(values);
		return {
			keyField,
			legend: values.length
				? { type: 'turnout', min: Math.min(...values), max: Math.max(...values) }
				: null,
			items: rows
				.map((r) => {
					const key = keyOf(r);
					if (key === null) return null;
					const turnoutPercent =
						r.turnout === null || r.turnout === undefined ? null : Number(r.turnout) * 100;
					return {
						key,
						color: turnoutPercent === null ? null : (scale(turnoutPercent) ?? null),
						turnoutPercent
					};
				})
				.filter((r) => r !== null) as RegionItem[]
		};
	}

	if (mapInformation === 'Hochburg') {
		const origColor = rows.find((r) => r.color)?.color ?? '#999999';
		const values = rows
			.map((r) =>
				r.votePercent === null || r.votePercent === undefined ? null : Number(r.votePercent) * 100
			)
			.filter((v): v is number => v !== null);
		const scale = partyColorScale(values, origColor);
		return {
			keyField,
			legend: values.length
				? {
						type: 'party',
						partyName: selectedParty ?? '',
						color: origColor,
						min: Math.min(...values),
						max: Math.max(...values)
					}
				: null,
			items: rows
				.map((r) => {
					const key = keyOf(r);
					if (key === null) return null;
					const votePercent =
						r.votePercent === null || r.votePercent === undefined
							? null
							: Number(r.votePercent) * 100;
					return {
						key,
						color: votePercent === null ? null : (scale(votePercent) ?? null),
						votePercent,
						partyName: selectedParty ?? null,
						notCompeting: votePercent === null
					};
				})
				.filter((r) => r !== null) as RegionItem[]
		};
	}

	if (mapInformation === 'Stimmensplitting') {
		// votePercent carries Erst − Zweit in points; an area without a direct candidate of this party
		// (no Erststimme row) is notCompeting rather than 0.
		const byKey = new Map<string, { e?: number; z?: number }>();
		for (const r of rows) {
			const key = keyOf(r);
			if (key === null || r.votePercent == null) continue;
			const pair = byKey.get(key) ?? {};
			if (r.votetypeId === 0) pair.e = Number(r.votePercent) * 100;
			if (r.votetypeId === 1) pair.z = Number(r.votePercent) * 100;
			byKey.set(key, pair);
		}
		const diffs = Array.from(byKey, ([key, { e, z }]) => ({
			key,
			diff: e !== undefined && z !== undefined ? e - z : null
		}));
		const values = diffs.map((d) => d.diff).filter((v): v is number => v !== null);
		const scale = diffColorScale(values);
		const bound = Math.max(0, ...values.map(Math.abs));
		return {
			keyField,
			legend: values.length
				? { type: 'diff', partyName: selectedParty ?? '', min: -bound, max: bound }
				: null,
			items: diffs.map(({ key, diff }) => ({
				key,
				color: diff === null ? null : (scale(diff) ?? null),
				votePercent: diff,
				partyName: selectedParty ?? null,
				notCompeting: diff === null
			}))
		};
	}

	// Stärkste Partei / 2. Stärkste Partei
	const counts = new Map<string, { color: string; count: number }>();
	for (const r of rows) {
		if (!r.color || !r.nameShort) continue;
		const entry = counts.get(r.nameShort);
		if (entry) entry.count += 1;
		else counts.set(r.nameShort, { color: r.color, count: 1 });
	}
	const entries = Array.from(counts, ([name, { color, count }]) => ({ name, color, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
		.map(({ name, color }) => ({ name, color }));

	return {
		keyField,
		legend: entries.length ? { type: 'parties', entries } : null,
		items: rows
			.map((r) => {
				const key = keyOf(r);
				if (key === null || !r.color) return null;
				const votePercent =
					r.votePercent === null || r.votePercent === undefined
						? null
						: Number(r.votePercent) * 100;
				return {
					key,
					color: r.color,
					votePercent,
					partyName: r.nameShort ?? null,
					families: r.families ?? (r.partyFamilyId === undefined ? null : [r.partyFamilyId])
				};
			})
			.filter((r) => r !== null) as RegionItem[]
	};
}
