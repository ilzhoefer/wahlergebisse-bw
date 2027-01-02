// This file is auto-generated. Do not edit manually.
// @generated
/* eslint-disable */
// biome-ignore-all lint: This file is auto-generated
// biome-ignore-all assist: This file is auto-generated
// biome-ignore-all syntax: This file is auto-generated
import { Client as UrqlClient, fetchExchange } from '@urql/core';
import { cacheExchange } from '@urql/exchange-graphcache';
import { schema } from './schema.js';
import {
	makeMutation,
	makeSubscription,
	makeQuery,
	ResettableClient,
	rumbleExchange
} from '@m1212e/rumble/client';

/**
 * A postal address, modeled after the OIDC `address` claim and schema.org's PostalAddress.
 */
export type Address = {
	streetAddress: String | null;
	locality: String | null;
	region: String | null;
	postalCode: String | null;
	countryCode: String | null;
};

export type String = string;

/**
 * Input counterpart of Address, validated and normalized with Google's libaddressinput metadata (offline). countryCode and streetAddress are required, the other fields depend on the country.
 */
export type AddressInput = {
	streetAddress: String;
	locality?: String | null | undefined;
	region?: String | null | undefined;
	postalCode?: String | null | undefined;
	countryCode: String;
};

/**
 * A 64 bit integer: a number, or text beyond 2^53 where JavaScript would round it. Arguments take both.
 */
export type BigInt = number | bigint;

export type BigIntWhereInputArgument = {
	eq?: BigInt | bigint | null | undefined;
	ne?: BigInt | bigint | null | undefined;
	in?: (BigInt | bigint)[] | null | undefined;
	notIn?: (BigInt | bigint)[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: BigInt | bigint | null | undefined;
	gte?: BigInt | bigint | null | undefined;
	lt?: BigInt | bigint | null | undefined;
	lte?: BigInt | bigint | null | undefined;
	AND?: BigIntWhereInputArgument[] | null | undefined;
	OR?: BigIntWhereInputArgument[] | null | undefined;
	NOT?: BigIntWhereInputArgument | null | undefined;
};

export type Boolean = boolean;

export type BooleanWhereInputArgument = {
	eq?: Boolean | null | undefined;
	ne?: Boolean | null | undefined;
	in?: Boolean[] | null | undefined;
	notIn?: Boolean[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	AND?: BooleanWhereInputArgument[] | null | undefined;
	OR?: BooleanWhereInputArgument[] | null | undefined;
	NOT?: BooleanWhereInputArgument | null | undefined;
};

export type CandidateHit = {
	name: String;
	party: String | null;
	rs: String;
	electionType: Int;
	date: String;
};

export type Int = number;

export type CandidateResult = {
	name: String;
	votes: Float;
	elected: Boolean;
};

export type Float = number;

/**
 * A point in time, ISO 8601 text
 */
export type DateTime = Date;

export type DateTimeWhereInputArgument = {
	eq?: DateTime | null | undefined;
	ne?: DateTime | null | undefined;
	in?: DateTime[] | null | undefined;
	notIn?: DateTime[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: DateTime | null | undefined;
	gte?: DateTime | null | undefined;
	lt?: DateTime | null | undefined;
	lte?: DateTime | null | undefined;
	AND?: DateTimeWhereInputArgument[] | null | undefined;
	OR?: DateTimeWhereInputArgument[] | null | undefined;
	NOT?: DateTimeWhereInputArgument | null | undefined;
};

export type DateWhereInputArgument = {
	eq?: Date | null | undefined;
	ne?: Date | null | undefined;
	in?: Date[] | null | undefined;
	notIn?: Date[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: Date | null | undefined;
	gte?: Date | null | undefined;
	lt?: Date | null | undefined;
	lte?: Date | null | undefined;
	AND?: DateWhereInputArgument[] | null | undefined;
	OR?: DateWhereInputArgument[] | null | undefined;
	NOT?: DateWhereInputArgument | null | undefined;
};

/**
 * A decimal number as text, e.g. "19.99", with every digit it has. Arguments also take numbers, which clients may have rounded.
 */
export type Decimal = string;

export type DecimalWhereInputArgument = {
	eq?: Decimal | number | null | undefined;
	ne?: Decimal | number | null | undefined;
	in?: (Decimal | number)[] | null | undefined;
	notIn?: (Decimal | number)[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: Decimal | number | null | undefined;
	gte?: Decimal | number | null | undefined;
	lt?: Decimal | number | null | undefined;
	lte?: Decimal | number | null | undefined;
	AND?: DecimalWhereInputArgument[] | null | undefined;
	OR?: DecimalWhereInputArgument[] | null | undefined;
	NOT?: DecimalWhereInputArgument | null | undefined;
};

export type ElectionDate = {
	electionType: Int | null;
	date: String | null;
};

export type ElectionTypeOption = {
	electionType: Int;
	electionDescription: String | null;
};

export type EligibleGemeinden = {
	rsList: String[];
};

/**
 * An email address as the HTML standard defines it (https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address). Lowercased.
 */
export type EmailAddress = string;

export type FloatWhereInputArgument = {
	eq?: Float | null | undefined;
	ne?: Float | null | undefined;
	in?: Float[] | null | undefined;
	notIn?: Float[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: Float | null | undefined;
	gte?: Float | null | undefined;
	lt?: Float | null | undefined;
	lte?: Float | null | undefined;
	AND?: FloatWhereInputArgument[] | null | undefined;
	OR?: FloatWhereInputArgument[] | null | undefined;
	NOT?: FloatWhereInputArgument | null | undefined;
};

export type IntWhereInputArgument = {
	eq?: Int | null | undefined;
	ne?: Int | null | undefined;
	in?: Int[] | null | undefined;
	notIn?: Int[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: Int | null | undefined;
	gte?: Int | null | undefined;
	lt?: Int | null | undefined;
	lte?: Int | null | undefined;
	AND?: IntWhereInputArgument[] | null | undefined;
	OR?: IntWhereInputArgument[] | null | undefined;
	NOT?: IntWhereInputArgument | null | undefined;
};

/**
 * Any JSON value
 */
export type JSON = any;

export type JSONWhereInputArgument = {
	eq?: JSON | null | undefined;
	ne?: JSON | null | undefined;
	in?: JSON[] | null | undefined;
	notIn?: JSON[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	AND?: JSONWhereInputArgument[] | null | undefined;
	OR?: JSONWhereInputArgument[] | null | undefined;
	NOT?: JSONWhereInputArgument | null | undefined;
};

export type Legend = {
	type: String;
	min: Float | null;
	max: Float | null;
	partyName: String | null;
	color: String | null;
	entries: () => LegendEntry[] | null;
};

export type LegendEntry = {
	name: String;
	color: String;
};

export type MandateDirect = {
	name: String | null;
	party: String;
	percent: Float | null;
	seat: Boolean;
};

export type MandateList = {
	name: String;
	party: String;
	listPlace: Int | null;
};

export type MapModes = {
	possibleModes: String[];
	selectedMode: String;
};

export type PartyOption = {
	nameShort: String | null;
	partyFamilyId: Int;
};

/**
 * A person's name. Unicode letters from any script, with space, apostrophe, hyphen and period between name parts. NFC normalized, invisible characters stripped, whitespace collapsed, typographic apostrophes and dashes corrected.
 */
export type PersonName = string;

/**
 * A phone number, validated with real per-country rules and sent as E.164 (https://en.wikipedia.org/wiki/E.164), e.g. +4915123456789. The country calling code is required.
 */
export type PhoneNumber = string;

export type Query = {
	electionTypes: () => ElectionTypeOption[];
	allElectionDates: () => ElectionDate[];
	mapModes: (p: { electionType: Int }) => MapModes;
	parties: (p: { electionType: Int; date: String }) => PartyOption[];
	wahlkreisMandates: (p: { date: String; electionType: Int }) => WahlkreisMandates[];
	candidateResults: (p: {
		electionType: Int;
		date: String;
		rs: String;
		party: String;
		station?: String | null | undefined;
	}) => CandidateResult[];
	searchCandidates: (p: { q: String }) => CandidateHit[];
	eligibleGemeinden: (p: { electionType: Int; date: String }) => EligibleGemeinden;
	regionData: (p: {
		electionType: Int;
		date: String;
		mapMode: String;
		mapInformation: String;
		party?: String | null | undefined;
		voteType?: String | null | undefined;
		rs?: String[] | null | undefined;
		ballots?: String | null | undefined;
	}) => RegionData;
	regionBreakdowns: (p: {
		electionType: Int;
		date: String;
		mapMode: String;
		rs?: String[] | null | undefined;
		voteType?: String | null | undefined;
		ballots?: String | null | undefined;
	}) => RegionBreakdown[];
};

export type RegionBreakdown = {
	key: String;
	turnout: Float | null;
	eligible: Float | null;
	seatTotal: Int | null;
	postalElsewhere: Boolean;
	stations: Int;
	stationsMissing: Int;
	rows: () => RegionBreakdownRow[];
};

export type RegionBreakdownRow = {
	partyName: String | null;
	families: Int[];
	color: String | null;
	votePercent: Float | null;
	voteCount: Int | null;
	seats: Int | null;
	candidate: String | null;
};

export type RegionData = {
	keyField: String;
	legend: () => Legend | null;
	items: () => RegionItem[];
};

export type RegionItem = {
	key: String;
	color: String | null;
	turnoutPercent: Float | null;
	votePercent: Float | null;
	partyName: String | null;
	families: Int[] | null;
	notCompeting: Boolean | null;
};

export type SortingParameter = 'asc' | 'desc';

export type StringWhereInputArgument = {
	eq?: String | null | undefined;
	ne?: String | null | undefined;
	in?: String[] | null | undefined;
	notIn?: String[] | null | undefined;
	isNull?: Boolean | null | undefined;
	isNotNull?: Boolean | null | undefined;
	gt?: String | null | undefined;
	gte?: String | null | undefined;
	lt?: String | null | undefined;
	lte?: String | null | undefined;
	like?: String | null | undefined;
	ilike?: String | null | undefined;
	notLike?: String | null | undefined;
	notIlike?: String | null | undefined;
	AND?: StringWhereInputArgument[] | null | undefined;
	OR?: StringWhereInputArgument[] | null | undefined;
	NOT?: StringWhereInputArgument | null | undefined;
};

export type WahlkreisMandates = {
	districtId: String;
	direct: () => MandateDirect | null;
	list: () => MandateList[];
	rs: String[];
	bezirke: String[];
};

export type Mutation = {};

export type Subscription = {};

export const defaultOptions: ConstructorParameters<typeof UrqlClient>[0] = {
	url: '/graphql',
	fetchSubscriptions: true,
	exchanges: [
		cacheExchange({
			schema,
			keys: {
				Address: () => null,
				CandidateHit: () => null,
				CandidateResult: () => null,
				ElectionDate: () => null,
				ElectionTypeOption: () => null,
				EligibleGemeinden: () => null,
				Legend: () => null,
				LegendEntry: () => null,
				MandateDirect: () => null,
				MandateList: () => null,
				MapModes: () => null,
				PartyOption: () => null,
				RegionBreakdown: () => null,
				RegionBreakdownRow: () => null,
				RegionData: () => null,
				RegionItem: () => null,
				WahlkreisMandates: () => null
			}
		}),
		rumbleExchange,
		fetchExchange
	],
	fetchOptions: {
		credentials: 'include'
	},
	requestPolicy: 'cache-and-network'
};

const clientOn = (urqlClient: UrqlClient | ResettableClient) => ({
	/**
	 * Runs a mutation. Pass its arguments under `__args` and pick the fields
	 * to return.
	 *
	 * @example
	 * ```ts
	 * await client.mutate.updateUser({ __args: { id, name }, id: true });
	 * ```
	 */
	mutate: makeMutation<Mutation>({
		urqlClient,
		schema
	}),

	/**
	 * Subscribes to updates. The queries of a table have a twin here that sends
	 * its result again whenever it changes. Await it for the first result,
	 * subscribe to it for the rest.
	 *
	 * @example
	 * ```ts
	 * const users = await client.subscribe.users({ id: true, name: true });
	 * users.subscribe((u) => console.log(u));
	 * ```
	 */
	subscribe: makeSubscription<Subscription, false>({
		urqlClient,
		schema
	}),

	/**
	 * Fetches data. Pick the fields you need.
	 *
	 * @example
	 * ```ts
	 * const users = await client.query.users({ id: true, name: true });
	 * ```
	 */
	query: makeQuery<Query, false>({
		urqlClient,
		schema
	})
});

const resettable = (urqlClient: ResettableClient) => ({
	...clientOn(urqlClient),

	/**
	 * Forgets everything the API answered so far. Call it when the user changes,
	 * after a login or logout: open queries and subscriptions ask again with the
	 * new cookies, and answers still on their way to the old user are dropped.
	 */
	reset: () => urqlClient.reset()
});

/**
 * Makes a client with a cache of its own. A server that renders pages makes one
 * per request. The options go over `defaultOptions`.
 *
 * @example
 * ```ts
 * const client = createClient({
 *   fetchOptions: { headers: { cookie: request.headers.get("cookie") ?? "" } },
 * });
 * ```
 */
export const createClient = (options: Partial<typeof defaultOptions> = {}) =>
	resettable(new ResettableClient({ ...defaultOptions, ...options }));

/**
 * The client of the page. Where there is none, as on a server, its requests
 * share nothing, not even a cache: use `createClient` there.
 */
export const client = resettable(new ResettableClient(defaultOptions, { isForBrowser: true }));
