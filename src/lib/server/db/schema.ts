import {
	pgTable,
	integer,
	bigint,
	serial,
	text,
	date,
	boolean,
	numeric,
	real,
	timestamp,
	foreignKey,
	unique,
	index,
	jsonb
} from 'drizzle-orm/pg-core';
import type { CityStatus, CrawlLogEntry } from '../scraper/client';

/**
 * Domain notes (ported from the retired SQL/createdb.sql, see git history):
 * - `rs` (Regionalschlüssel) is the 12-digit regional key identifying a municipality; the primary
 *   join key almost everywhere.
 * - `ags` (Amtlicher Gemeindeschlüssel) is an 8-digit key derived from `rs`, used only for building
 *   the scraper's komm.one API URLs.
 * - `electionId` is scoped per `rs`, not globally unique — most FKs to `elections` are composite
 *   `(electionId, rs)`.
 * - `partyId` is scoped per `(electionId, rs, votetypeId)`; ballot order/numbering differs between
 *   elections, so `partyId` alone does not identify a party across elections. Use `partyFamilyId`
 *   (via `electionPartyFamily`) to compare the same party across elections.
 * - `votetypeId` distinguishes vote types within one election (e.g. list vote vs. personalized vote).
 * - `psId` (polling station) is scoped per `(electionId, rs)`; can be a postal-only "station".
 *
 * The source schema (and the real, currently-deployed database) has no single-column primary key on
 * most tables — only composite UNIQUE constraints. Every table below still has that original composite
 * key, preserved as a `unique(...)` constraint — but each also gets a surrogate `id: serial().primaryKey()`
 * column, added so rumble's table introspection (which only recognizes single-column primary keys, not
 * composite ones — see the "Rumble migration B" plan notes) can process every table without crashing.
 * The surrogate `id` is not used by any application query; the composite natural key is still how rows
 * are actually looked up and joined everywhere in this codebase.
 */

export const cities = pgTable('cities', {
	rs: bigint('rs', { mode: 'number' }).primaryKey(),
	ags: bigint('ags', { mode: 'number' }),
	name: text('name'),
	population: integer('population')
});

export const electionType = pgTable('election_type', {
	electionType: integer('election_type').primaryKey(),
	electionDescription: text('election_description')
});

export const party = pgTable('party', {
	partyFamilyId: integer('party_family_id').primaryKey(),
	nameShort: text('name_short'),
	nameLong: text('name_long'),
	color: text('color')
});

export const elections = pgTable(
	'elections',
	{
		id: serial('id').primaryKey(),
		electionId: integer('election_id').notNull(),
		electionType: integer('election_type').references(() => electionType.electionType),
		electionName: text('election_name'),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		date: date('date', { mode: 'string' }),
		/** Additional result ID from Votemanager (the source system behind komm.one). */
		resultId: text('result_id')
	},
	(table) => [
		unique('unique_elections').on(table.electionId, table.rs),
		index('idx_elections_election_id_rs').on(
			table.electionId,
			table.rs,
			table.electionType,
			table.date
		)
	]
);

export const electionsVotetypes = pgTable(
	'elections_votetypes',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' }).notNull(),
		electionId: integer('election_id').notNull(),
		votetypeId: integer('votetype_id').notNull(),
		votetypeDescription: text('votetype_description')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		unique('unique_elections_votetypes').on(table.electionId, table.rs, table.votetypeId)
	]
);

/** For personalized elections (Erststimme) the candidate is the party. */
export const electionParty = pgTable(
	'election_party',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionId: integer('election_id').notNull(),
		/** Party ID inside one election+city, counted up in ballot order. Not stable across elections. */
		partyId: integer('party_id').notNull(),
		votetypeId: integer('votetype_id').notNull(),
		psId: integer('ps_id'),
		name: text('name'),
		color: text('color'),
		nameLong: text('name_long')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		unique('unique_election_party').on(table.rs, table.partyId, table.electionId, table.votetypeId)
	]
);

/**
 * Maps parties/candidates to their party family (their real party) for one election. Needed because
 * ballot order/party_id differs between elections and votetypes, and a list/candidate can be shared
 * between parties.
 */
export const electionPartyFamily = pgTable(
	'election_party_family',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		// Nullable in the source SQL, but every ballot line gets classified into a family by
		// update_party_family (see new_data_functions.R) — never actually null once written.
		partyFamilyId: integer('party_family_id')
			.notNull()
			.references(() => party.partyFamilyId),
		electionId: integer('election_id').notNull(),
		psId: integer('ps_id'),
		partyId: integer('party_id').notNull(),
		votetypeId: integer('votetype_id').notNull()
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		foreignKey({
			columns: [table.partyId, table.electionId, table.votetypeId, table.rs],
			foreignColumns: [
				electionParty.partyId,
				electionParty.electionId,
				electionParty.votetypeId,
				electionParty.rs
			]
		}),
		unique('unique_election_party_family').on(
			table.electionId,
			table.rs,
			table.partyFamilyId,
			table.partyId,
			table.votetypeId
		)
	]
);

export const pollingStations = pgTable(
	'polling_stations',
	{
		id: serial('id').primaryKey(),
		psId: integer('ps_id').notNull(),
		name: text('name'),
		/** DB column is genuinely spelled "adress" (typo in the original schema) — preserved as-is. */
		address: text('adress'),
		/** Accessibility info (barrierefrei) for normal stations; null/cleared for postal stations. */
		description: text('description'),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		date: date('date', { mode: 'string' }),
		isPostal: boolean('is_postal'),
		electionId: integer('election_id').notNull(),
		/** komm.one's counting status as of the last crawl ("eingegangen", …); see getResultsCity. */
		status: text('status')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		unique('unique_polling_stations').on(table.psId, table.rs, table.electionId),
		index('idx_polling_stations_election_id_rs').on(table.electionId, table.rs)
	]
);

/** Detailed per-polling-station results for each party/candidate. */
export const electionResult = pgTable(
	'election_result',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionId: integer('election_id').notNull(),
		psId: integer('ps_id').notNull(),
		partyId: integer('party_id').notNull(),
		votetypeId: integer('votetype_id').notNull(),
		voteCount: numeric('vote_count'),
		votePercent: numeric('vote_percent'),
		candidateName: text('candidate_name').notNull(),
		/** Currently not populated by the scraper. */
		candidateOccupation: text('candidate_occupation'),
		/** Currently not populated by the scraper. */
		candidateAge: integer('candidate_age')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		foreignKey({
			columns: [table.psId, table.electionId, table.rs],
			foreignColumns: [pollingStations.psId, pollingStations.electionId, pollingStations.rs]
		}),
		foreignKey({
			columns: [table.votetypeId, table.electionId, table.rs],
			foreignColumns: [
				electionsVotetypes.votetypeId,
				electionsVotetypes.electionId,
				electionsVotetypes.rs
			]
		}),
		unique('unique_election_result').on(
			table.rs,
			table.partyId,
			table.electionId,
			table.psId,
			table.candidateName,
			table.votetypeId
		),
		index('idx_election_result').on(table.electionId, table.psId, table.rs)
	]
);

/** Aggregated turnout/meta numbers for each polling station. */
export const electionResultPs = pgTable(
	'election_result_ps',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionId: integer('election_id').notNull(),
		psId: integer('ps_id').notNull(),
		votetypeId: integer('votetype_id').notNull(),
		votesEligible: numeric('votes_eligible'),
		voters: numeric('voters'),
		invalidBallots: numeric('invalid_ballots'),
		validBallots: numeric('valid_ballots'),
		/** Can differ from `voters` if one voter has more than one vote. */
		votesCast: numeric('votes_cast'),
		turnout: numeric('turnout'),
		/** The station's `status` when these figures were fetched. */
		status: text('status')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		foreignKey({
			columns: [table.psId, table.electionId, table.rs],
			foreignColumns: [pollingStations.psId, pollingStations.electionId, pollingStations.rs]
		}),
		foreignKey({
			columns: [table.votetypeId, table.electionId, table.rs],
			foreignColumns: [
				electionsVotetypes.votetypeId,
				electionsVotetypes.electionId,
				electionsVotetypes.rs
			]
		}),
		unique('unique_election_result_ps').on(
			table.rs,
			table.electionId,
			table.psId,
			table.votetypeId
		),
		index('idx_election_result_ps').on(table.electionId, table.psId, table.rs)
	]
);

/**
 * Maps polling stations to postal voting records. Only maintained for Stuttgart, which is the only
 * city with a 1:1 relationship between postal and normal polling stations.
 */
export const electionPsPostalMapping = pgTable(
	'election_ps_postal_mapping',
	{
		id: serial('id').primaryKey(),
		// Key columns are nullable in the source SQL, but a mapping row is meaningless without all
		// four identifying values, so they're never actually null once written.
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		psId: integer('ps_id').notNull(),
		psIdPostal: integer('ps_id_postal')
	},
	(table) => [
		unique('unique_election_ps_postal_mapping').on(
			table.rs,
			table.electionType,
			table.date,
			table.psId
		)
	]
);

/**
 * Maps municipalities to voting districts (Wahlkreise). If a municipality has more than one voting
 * district, polling stations are maintained as well.
 *
 * NOTE: deliberately kept as a `unique()` constraint, not converted to `primaryKey()` like its sibling
 * mapping tables — `psId` is genuinely, intentionally nullable here (single-district municipalities
 * have no per-station row), and Postgres primary keys cannot contain NULLs. Not exposed as a rumble
 * `implementObject()`/`implementQuery()` table for this reason; read via manual Drizzle queries instead.
 */
export const electionVoteDistrictMapping = pgTable(
	'election_vote_district_mapping',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' }),
		electionType: integer('election_type').references(() => electionType.electionType),
		date: date('date', { mode: 'string' }),
		/** Only maintained if the whole municipality is split into different voting districts. */
		psId: integer('ps_id'),
		/** Official voting district ID. */
		districtId: integer('district_id')
	},
	(table) => [
		unique('unique_election_vote_district_mapping').on(
			table.rs,
			table.electionType,
			table.date,
			table.psId
		),
		// One district per station (above), but several for a whole municipality (ps_id null) that is
		// split into them: those rows only have to differ in their district.
		unique('unique_election_vote_district_mapping_district')
			.on(table.rs, table.electionType, table.date, table.psId, table.districtId)
			.nullsNotDistinct()
	]
);

/**
 * Tracks elected candidates for each election, including Ausgleichsmandat (leveling-seat) cases for
 * Unechte Teilortswahl municipalities.
 */
export const electionElectedCandidates = pgTable(
	'election_elected_candidates',
	{
		id: serial('id').primaryKey(),
		// rs/electionType/date/electionId/name are nullable in the source SQL, but a row is meaningless
		// without those five, so they're never actually null once written. partyId is genuinely nullable
		// though — get_elected_members joins the API's "Wahlvorschlag" candidate-list name against
		// election_party.name, and that join can legitimately miss (independent candidates, list-name
		// formatting mismatches), same as in the original.
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		electionId: integer('election_id').notNull(),
		partyId: integer('party_id'),
		name: text('name').notNull(),
		mandateType: text('mandate_type')
	},
	(table) => [
		// Members without a matched list (party null) must not be stored twice either.
		unique('unique_election_elected_candidates')
			.on(table.rs, table.electionType, table.date, table.electionId, table.partyId, table.name)
			.nullsNotDistinct(),
		// Trigram index for the `name ILIKE '%…%'` search (needs the pg_trgm extension).
		index('idx_election_elected_candidates_name_trgm').using('gin', table.name.op('gin_trgm_ops'))
	]
);

// The six aggregate tables below have no NOT NULL constraints in the source SQL, but every column in
// their identifying key is always populated by update_aggregate_party (new_data_functions.R) — a
// rollup row is meaningless without knowing which region/district, election, date and vote type it's
// for. Adding NOT NULL here (required for primaryKey()) reflects that real invariant, not a new one.

/**
 * Precomputed per-candidate totals in one Gemeinde: votes summed over its stations, and for list
 * elections (Gemeinderats-/Kreistagswahl) the place on the ballot list and whether they won a seat.
 * Rebuilt after each crawl (`updateCandidates`, `updateErststimmeCandidates`); feeds the candidate
 * pages and the Listenspringer analysis. A Kreistag or Bundestag/Landtag candidate has one row per
 * Gemeinde of their Wahlkreis.
 */
export const electionCandidate = pgTable(
	'election_candidate',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		electionId: integer('election_id').notNull(),
		partyId: integer('party_id').notNull(),
		/** The list's name on the ballot (election_party.name). */
		listName: text('list_name'),
		name: text('name').notNull(),
		/** Lower-cased name tokens without titles, sorted — "Dr. Max Mustermann" and "Mustermann, Max"
		 * both become "max mustermann" (same rule as nameKey in map/queries.ts). */
		nameKey: text('name_key').notNull(),
		/** 1-based place on the ballot list — komm.one lists candidates in ballot order. Null for
		 * Bundestag/Landtag Erststimme candidates, who stand alone in their Wahlkreis. */
		position: integer('position'),
		/** Bundestag/Landtag: the Wahlkreis (a Gemeinde split across several has a row per Wahlkreis). */
		districtId: integer('district_id'),
		votes: integer('votes').notNull(),
		/** null where the source lists no elected members for this Gemeinde and election. */
		elected: boolean('elected'),
		/** The list is in alphabetical order, not a ranking — ballot position means nothing there. */
		listAlphabetical: boolean('list_alphabetical').notNull().default(false)
	},
	(table) => [
		// A split Gemeinde can have two Wahlkreise' candidates under one label; district null (list
		// elections) counts as equal.
		unique('unique_election_candidate')
			.on(table.rs, table.electionId, table.partyId, table.name, table.districtId)
			.nullsNotDistinct(),
		index('idx_election_candidate_name_key').on(table.nameKey),
		// Trigram index for the person search's `name ILIKE '%…%'` (needs the pg_trgm extension).
		index('idx_election_candidate_name_trgm').using('gin', table.name.op('gin_trgm_ops')),
		index('idx_election_candidate_election').on(table.electionType, table.date, table.rs)
	]
);

/** Precomputed rollup of results for each party across a region (municipality, district...). */
export const electionResultAggregatePartyRegion = pgTable(
	'election_result_aggregate_party_region',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' }).notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		partyFamilyId: integer('party_family_id')
			.notNull()
			.references(() => party.partyFamilyId),
		color: text('color'),
		votetypeId: integer('votetype_id').notNull(),
		voteCount: integer('vote_count'),
		votePercent: numeric('vote_percent')
	},
	(table) => [
		unique('unique_election_result_aggregate_party_region').on(
			table.partyFamilyId,
			table.rs,
			table.electionType,
			table.date,
			table.votetypeId
		),
		// The map filters by election + date; the unique key above leads with other columns.
		index('idx_election_result_aggregate_party_region_election').on(table.electionType, table.date)
	]
);

/** Precomputed general election statistics (turnout etc.) for each region. */
export const electionResultAggregateMetaRegion = pgTable(
	'election_result_aggregate_meta_region',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' }).notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		votetypeId: integer('votetype_id').notNull(),
		votesEligible: numeric('votes_eligible'),
		voters: numeric('voters'),
		invalidBallots: numeric('invalid_ballots'),
		validBallots: numeric('valid_ballots'),
		votesCast: numeric('votes_cast'),
		turnout: numeric('turnout')
	},
	(table) => [
		unique('unique_election_result_aggregate_meta_region').on(
			table.rs,
			table.electionType,
			table.date,
			table.votetypeId
		),
		index('idx_election_result_aggregate_meta_region_election').on(table.electionType, table.date)
	]
);

/**
 * Precomputed rollup of results for each party by polling station. Only populated for Stuttgart (the
 * only city with a 1:1 postal/normal polling-station mapping, see `electionPsPostalMapping`) — do not
 * use this table for other municipalities' per-station data, use `electionResult` directly instead.
 */
export const electionResultAggregatePartyPs = pgTable(
	'election_result_aggregate_party_ps',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		psId: integer('ps_id').notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		partyFamilyId: integer('party_family_id')
			.notNull()
			.references(() => party.partyFamilyId),
		color: text('color'),
		votetypeId: integer('votetype_id').notNull(),
		voteCount: integer('vote_count'),
		votePercent: numeric('vote_percent')
	},
	(table) => [
		unique('unique_election_result_aggregate_party_ps').on(
			table.partyFamilyId,
			table.psId,
			table.rs,
			table.electionType,
			table.date,
			table.votetypeId
		),
		index('idx_election_result_aggregate_party_ps_election').on(table.electionType, table.date)
	]
);

/** Stuttgart-only equivalent of `electionResultAggregateMetaRegion`, at polling-station grain. */
export const electionResultAggregateMetaPs = pgTable(
	'election_result_aggregate_meta_ps',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		psId: integer('ps_id').notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		votetypeId: integer('votetype_id').notNull(),
		votesEligible: numeric('votes_eligible'),
		voters: numeric('voters'),
		invalidBallots: numeric('invalid_ballots'),
		validBallots: numeric('valid_ballots'),
		votesCast: numeric('votes_cast'),
		turnout: numeric('turnout')
	},
	(table) => [
		unique('unique_election_result_aggregate_meta_ps').on(
			table.rs,
			table.psId,
			table.electionType,
			table.date,
			table.votetypeId
		),
		index('idx_election_result_aggregate_meta_ps_election').on(table.electionType, table.date)
	]
);

/** Precomputed rollup of results for each party by voting district (Wahlkreis). */
export const electionResultAggregatePartyDistrict = pgTable(
	'election_result_aggregate_party_district',
	{
		id: serial('id').primaryKey(),
		districtId: integer('district_id').notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		partyFamilyId: integer('party_family_id')
			.notNull()
			.references(() => party.partyFamilyId),
		color: text('color'),
		votetypeId: integer('votetype_id').notNull(),
		voteCount: integer('vote_count'),
		votePercent: numeric('vote_percent')
	},
	(table) => [
		unique('unique_election_result_aggregate_party_district').on(
			table.partyFamilyId,
			table.districtId,
			table.electionType,
			table.date,
			table.votetypeId
		),
		index('idx_election_result_aggregate_party_district_election').on(
			table.electionType,
			table.date
		)
	]
);

/** General election statistics by voting district (Wahlkreis). */
export const electionResultAggregateMetaDistrict = pgTable(
	'election_result_aggregate_meta_district',
	{
		id: serial('id').primaryKey(),
		districtId: integer('district_id').notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		date: date('date', { mode: 'string' }).notNull(),
		votetypeId: integer('votetype_id').notNull(),
		votesEligible: numeric('votes_eligible'),
		voters: numeric('voters'),
		invalidBallots: numeric('invalid_ballots'),
		validBallots: numeric('valid_ballots'),
		votesCast: numeric('votes_cast'),
		turnout: numeric('turnout')
	},
	(table) => [
		unique('unique_election_result_aggregate_meta_district').on(
			table.electionType,
			table.districtId,
			table.date,
			table.votetypeId
		)
	]
);

/**
 * Thesis-specific: name-based predictions (age, gender, perceived origin) of candidates. Not read by
 * any of the public app's three features (map, CSV export, admin crawl) — kept for schema completeness.
 */
export const analysisName = pgTable(
	'analysis_name',
	{
		id: serial('id').primaryKey(),
		electionType: integer('election_type').references(() => electionType.electionType),
		date: date('date', { mode: 'string' }),
		rs: bigint('rs', { mode: 'number' }).references(() => cities.rs),
		aiModel: text('ai_model'),
		/** Names are passed to the model multiple times; this is the run index. */
		run: integer('run'),
		candidateName: text('candidate_name'),
		partyId: integer('party_id'),
		candidateAge: integer('candidate_age'),
		/** 1 = very likely male, 10 = very unlikely male. */
		candidateGender: integer('candidate_gender'),
		/** 1 = very likely of German origin, 10 = very unlikely of German origin. */
		candidateOrigin: integer('candidate_origin')
	},
	(table) => [
		unique('unique_analysis_name').on(
			table.electionType,
			table.date,
			table.rs,
			table.aiModel,
			table.run,
			table.candidateName,
			table.partyId
		)
	]
);

/**
 * Thesis-specific: variance of vote counts between candidates within one party list at a polling
 * station. Not read by any of the public app's three features — kept for schema completeness.
 */
export const analysisVariance = pgTable(
	'analysis_variance',
	{
		id: serial('id').primaryKey(),
		electionType: integer('election_type').references(() => electionType.electionType),
		date: date('date', { mode: 'string' }),
		rs: bigint('rs', { mode: 'number' }).references(() => cities.rs),
		psId: integer('ps_id'),
		partyId: integer('party_id'),
		standardDeviation: numeric('standard_deviation'),
		cv: numeric('cv')
	},
	(table) => [
		unique('unique_analysis_variance').on(
			table.electionType,
			table.date,
			table.rs,
			table.psId,
			table.partyId
		)
	]
);

/**
 * Tracks one admin-triggered scraper run (Phase 3). Not part of the legacy R schema — new for the
 * rewrite. Durable record of progress/outcome so the admin page can show "last run" status even after
 * a server restart, independent of the in-process crawl-runner singleton used for live progress.
 */
export const crawlRun = pgTable('crawl_run', {
	id: serial('id').primaryKey(),
	electionType: integer('election_type').notNull(),
	date: date('date', { mode: 'string' }).notNull(),
	/** 'running' | 'done' | 'error' */
	status: text('status').notNull(),
	currentStep: text('current_step'),
	/** Progress log entries, latest only (truncated to a reasonable size). */
	log: jsonb('log').$type<CrawlLogEntry[]>(),
	/** `rs -> status` once the run has ended, so the admin map can show it after a reload. */
	cityStatus: jsonb('city_status').$type<Record<number, CityStatus>>(),
	error: text('error'),
	startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
	finishedAt: timestamp('finished_at', { withTimezone: true })
});

/** One answer (or person) of a `localVote`, in the order of the source. */
export interface LocalVoteOption {
	name: string;
	votes: number;
	color: string | null;
}

/**
 * Bürgermeisterwahlen and Bürgerentscheide: the result of the whole Gemeinde, one row per round. Unlike
 * `election_result`, which has a single election per Gemeinde, type and day, it also has the runoffs.
 * Who won and whether the quorum was reached follows from these figures, see src/lib/localVote.ts.
 */
export const localVote = pgTable(
	'local_vote',
	{
		id: serial('id').primaryKey(),
		rs: bigint('rs', { mode: 'number' })
			.notNull()
			.references(() => cities.rs),
		electionId: integer('election_id').notNull(),
		electionType: integer('election_type')
			.notNull()
			.references(() => electionType.electionType),
		/** The day people voted. komm.one files a runoff under the first round's day (`elections.date`);
		 * this is its own, unless the source doesn't tell it. */
		date: date('date', { mode: 'string' }).notNull(),
		title: text('title').notNull(),
		/** Stichwahl, or Neuwahl as it was called until 2023: the most votes win. */
		runoff: boolean('runoff').notNull(),
		/** What a Bürgerentscheid asked, where the source says so. */
		question: text('question'),
		/** Votes an answer needs to be binding, where the source says so. */
		quorum: integer('quorum'),
		eligible: integer('eligible'),
		voters: integer('voters'),
		/** In %, as published: Bürgerentscheide since 2026 come without the number of those eligible. */
		turnout: real('turnout'),
		invalid: integer('invalid'),
		valid: integer('valid').notNull(),
		options: jsonb('options').$type<LocalVoteOption[]>().notNull(),
		/** All Wahlbezirke are counted. */
		complete: boolean('complete').notNull(),
		/** The page people can check it on. */
		sourceUrl: text('source_url')
	},
	(table) => [
		foreignKey({
			columns: [table.electionId, table.rs],
			foreignColumns: [elections.electionId, elections.rs]
		}),
		unique('unique_local_vote').on(table.electionId, table.rs),
		index('idx_local_vote_type_date').on(table.electionType, table.date)
	]
);

/**
 * The one scheduled crawl (election night): while `active` and now is within [startsAt, endsAt], the
 * scheduler (src/lib/server/scheduler.ts) re-runs the crawl for this election `intervalMinutes` after
 * the previous run ended. At most one row — the admin page edits it in place.
 */
export const crawlSchedule = pgTable('crawl_schedule', {
	id: integer('id').primaryKey(),
	electionType: integer('election_type')
		.notNull()
		.references(() => electionType.electionType),
	date: date('date', { mode: 'string' }).notNull(),
	intervalMinutes: integer('interval_minutes').notNull(),
	startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
	endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
	active: boolean('active').notNull()
});
