/**
 * The invented elections behind the E2E tests: which Gemeinden vote, the lists, the people and every
 * vote. Everything is computed from fixed inputs, so each run sees the same numbers and the specs can
 * derive their expectations from here. Place and party names are real, people never are: they are all
 * called "Max" or "Erika Mustermann-<place><number>".
 */

export const GEMEINDERAT = 6;
export const KREISTAG = 5;
export const REGIONALWAHL = 4;
export const BUNDESTAG = 2;
export const LANDTAG = 3;
export const EUROPA = 1;
export const BUERGERMEISTER = 7;
export const ORTSCHAFTSRAT = 8;
export const BUERGERENTSCHEID = 9;

export interface Gemeinde {
	rs: number;
	ags: string;
	name: string;
	/** Short code in this Gemeinde's candidate names. */
	code: string;
	/** Added to the GRÜNE's weight, so the map isn't a single colour. */
	green: number;
	stations: { id: number; name: string; postal: boolean }[];
}

const stations = (n: number) => [
	...Array.from({ length: n }, (_, i) => ({
		id: 101 + i,
		name: `${String(i + 1).padStart(3, '0')}-01 Musterschule ${i + 1}`,
		postal: false
	})),
	{ id: 901, name: '900-01 Briefwahl', postal: true }
];

/** Four of Stuttgart's Wahlbezirke with their Briefwahlbezirke; the numbers exist in the boundary files. */
const STUTTGART_BEZIRKE = [
	['006-11', '006-61'],
	['006-20', '006-70'],
	['006-23', '006-73'],
	['005-24', '005-74']
];
const stuttgartStations = STUTTGART_BEZIRKE.flatMap(([urn, postal], i) => [
	{ id: 201 + i, name: `${urn} Musterhalle ${i + 1}`, postal: false },
	{ id: 301 + i, name: `${postal} Briefwahl`, postal: true }
]);

const g = (rs: number, name: string, code: string, green: number, n = 2): Gemeinde => ({
	rs,
	ags: agsOf(rs),
	name,
	code,
	green,
	stations: n === 0 ? stuttgartStations : stations(n)
});
/** rs 08 1 15 0003 003 → ags 08115003. */
function agsOf(rs: number): string {
	const s = String(rs).padStart(12, '0');
	return s.slice(0, 5) + s.slice(9);
}

/** At least one Gemeinde in each of the four Regierungsbezirke. */
export const GEMEINDEN: Gemeinde[] = [
	g(81110000000, 'Stuttgart', 'S', 20, 0),
	g(81150003003, 'Böblingen', 'BB', 0, 3),
	g(81150028028, 'Leonberg', 'LEO', 9),
	g(81155003021, 'Herrenberg', 'HBG', 4),
	g(81175005026, 'Göppingen', 'GP', -4),
	g(82120000000, 'Karlsruhe', 'KA', 14),
	g(83110000000, 'Freiburg im Breisgau', 'FR', 24),
	g(83355004043, 'Konstanz', 'KN', 16),
	g(84160041041, 'Tübingen', 'TUE', 26),
	g(84210000000, 'Ulm', 'UL', 2)
];
export const BOEBLINGEN = GEMEINDEN[1];
export const STUTTGART = GEMEINDEN[0];
export const LEONBERG = GEMEINDEN[2];
export const HERRENBERG = GEMEINDEN[3];
export const GOEPPINGEN = GEMEINDEN[4];
export const KARLSRUHE = GEMEINDEN[5];
export const FREIBURG = GEMEINDEN[6];

/** The Landtag's Wahlkreise, as in src/lib/server/scraper/vote-districts/. The stations of a Gemeinde
 * with several are spread over them: Stuttgart's in pairs of Urnen- and Briefwahlbezirk. */
const LANDTAG_WAHLKREISE: Record<string, number[]> = {
	S: [1, 2, 3, 4],
	BB: [5],
	LEO: [6],
	HBG: [6],
	GP: [10],
	KA: [27, 28],
	FR: [46, 47],
	KN: [56],
	TUE: [62],
	UL: [64]
};
export function wahlkreisOf(gemeinde: Gemeinde, station: Gemeinde['stations'][number]): number {
	const wks = LANDTAG_WAHLKREISE[gemeinde.code];
	const i = gemeinde.stations.indexOf(station);
	return wks[Math.min(gemeinde === STUTTGART ? Math.floor(i / 2) : i, wks.length - 1)];
}
/** What the Gemeinden contribute to one Wahlkreis, for `totals`. */
export const inWahlkreis = (wk: number, gemeinden: Gemeinde[]): Gemeinde[] =>
	gemeinden.map((x) => ({ ...x, stations: x.stations.filter((s) => wahlkreisOf(x, s) === wk) }));

/** Publishes nothing itself; its Landkreis's open data has its result of the Bundestagswahl 2025. */
export const OPEN_DATA_GEMEINDE = { rs: 81150051051, name: 'Weil im Schönbuch' };

export interface Liste {
	name: string;
	long: string;
	color: string;
	weight: number;
}
const PARTIES: Liste[] = [
	{
		name: 'CDU',
		long: 'Christlich Demokratische Union Deutschlands',
		color: '#32302e',
		weight: 30
	},
	{ name: 'GRÜNE', long: 'BÜNDNIS 90/DIE GRÜNEN', color: '#46962b', weight: 18 },
	{ name: 'SPD', long: 'Sozialdemokratische Partei Deutschlands', color: '#ff0000', weight: 15 },
	{ name: 'AfD', long: 'Alternative für Deutschland', color: '#009ee0', weight: 12 },
	{ name: 'FDP', long: 'Freie Demokratische Partei', color: '#ffed00', weight: 9 }
];
const LOCAL: Liste[] = [
	PARTIES[0],
	PARTIES[1],
	PARTIES[2],
	PARTIES[4],
	{ name: 'Musterliste', long: 'Unabhängige Musterliste', color: '#8a7f6d', weight: 14 }
];

export interface Election {
	id: number;
	type: number;
	date: string;
	title: string;
	gemeinden: Gemeinde[];
	/** Those of them that publish it on komm.one's API; all, if missing. See fake-landtag.ts for the others. */
	viaApi?: Gemeinde[];
	lists: Liste[];
	/** 0 = Erst-/Listenstimme, 1 = Zweitstimme. */
	votetypes: { id: number; titel: string }[];
	/** Percentage points added per list compared with its base weight. */
	swing: number[];
	/** A mayor's runoff, filed under `date`: the day it was held. */
	heldOn?: string;
	/** What a Bürgerentscheid asked. */
	question?: string;
}

const ONE_VOTE = [{ id: 0, titel: 'Stimmen' }];
const TWO_VOTES = [
	{ id: 0, titel: 'Erststimmen' },
	{ id: 1, titel: 'Zweitstimmen' }
];
const withoutStadtkreise = GEMEINDEN.filter((x) => !/^8\d{3}0{7}$/.test(String(x.rs)));

export const ELECTIONS: Election[] = [
	{
		id: 11,
		type: GEMEINDERAT,
		date: '2019-05-26',
		title: 'Gemeinderatswahl',
		gemeinden: GEMEINDEN,
		lists: LOCAL,
		votetypes: ONE_VOTE,
		swing: [3, -2, 2, 0, -3]
	},
	{
		id: 21,
		type: GEMEINDERAT,
		date: '2024-06-09',
		title: 'Gemeinderatswahl',
		gemeinden: GEMEINDEN,
		lists: LOCAL,
		votetypes: ONE_VOTE,
		swing: [0, 0, 0, 0, 0]
	},
	{
		id: 22,
		type: KREISTAG,
		date: '2024-06-09',
		title: 'Kreistagswahl',
		gemeinden: withoutStadtkreise,
		lists: LOCAL,
		votetypes: ONE_VOTE,
		swing: [2, 1, 0, 0, 0]
	},
	{
		id: 23,
		type: EUROPA,
		date: '2024-06-09',
		title: 'Europawahl',
		gemeinden: GEMEINDEN,
		lists: PARTIES,
		votetypes: ONE_VOTE,
		swing: [0, 0, 0, 3, 0]
	},
	{
		id: 24,
		type: REGIONALWAHL,
		date: '2024-06-09',
		title: 'Regionalwahl',
		gemeinden: GEMEINDEN.slice(0, 5),
		lists: LOCAL,
		votetypes: ONE_VOTE,
		swing: [1, 0, 0, 0, 0]
	},
	{
		id: 31,
		type: BUNDESTAG,
		date: '2021-09-26',
		title: 'Bundestagswahl',
		gemeinden: GEMEINDEN,
		lists: PARTIES,
		votetypes: TWO_VOTES,
		swing: [-4, 0, 6, -3, 4]
	},
	{
		id: 41,
		type: BUNDESTAG,
		date: '2025-02-23',
		title: 'Bundestagswahl',
		gemeinden: GEMEINDEN,
		lists: PARTIES,
		votetypes: TWO_VOTES,
		swing: [4, -2, -2, 8, -4]
	},
	{
		id: 172,
		type: LANDTAG,
		date: '2021-03-14',
		title: 'Landtagswahl BW 2021',
		gemeinden: GEMEINDEN.slice(0, 7),
		viaApi: [KARLSRUHE],
		lists: PARTIES,
		votetypes: ONE_VOTE,
		swing: [-3, 8, -3, -2, 1]
	},
	{
		id: 20260308, // given by the importer, see statistikElectionId
		type: LANDTAG,
		date: '2026-03-08',
		title: 'Landtagswahl 2026',
		gemeinden: GEMEINDEN,
		viaApi: [],
		lists: [...PARTIES, LOCAL[4]],
		votetypes: TWO_VOTES,
		swing: [2, 4, -4, 6, -3, -8]
	},
	{
		id: 51,
		type: BUERGERMEISTER,
		date: '2023-10-15',
		title: 'Bürgermeisterwahl',
		gemeinden: [BOEBLINGEN],
		lists: [],
		votetypes: ONE_VOTE,
		swing: []
	},
	{
		// Neither a boundary file nor a list of the Wahlkreise's Gemeinden exists for it.
		id: 32,
		type: BUNDESTAG,
		date: '2017-09-24',
		title: 'Bundestagswahl',
		gemeinden: [GEMEINDEN[5], GEMEINDEN[0]],
		lists: PARTIES,
		votetypes: TWO_VOTES,
		swing: [0, 0, 0, 0, 0]
	},
	// Several elections of one type on one day: a mayor's runoff, filed under the first round's day …
	...[
		{
			id: 53,
			title: 'Stichwahl Bürgermeisterwahl',
			names: ['Max', 'Erika'],
			swing: [0, 30],
			heldOn: '2022-10-30'
		},
		{ id: 52, title: 'Bürgermeisterwahl', names: ['Max', 'Erika', 'Max'], swing: [20, 0, 0] }
	].map(({ names, ...e }): Election => ({
		...e,
		type: BUERGERMEISTER,
		date: '2022-10-16',
		gemeinden: [GEMEINDEN[3]],
		lists: names.map((n, i) => ({
			name: `${n} Mustermann-OB${i + 1}`,
			long: `${n} Mustermann-OB${i + 1}`,
			color: '#8a7f6d',
			weight: 30
		})),
		votetypes: ONE_VOTE
	})),
	// … and the Ortschaften of a Gemeinde, each with its own lists in its own order.
	...[
		{ id: 61, title: 'Ortschaftsratswahl Musterdorf', lists: [LOCAL[4], PARTIES[0]] },
		{
			id: 62,
			title: 'Ortschaftsratswahl Musterhausen',
			lists: [{ ...LOCAL[4], name: 'Dorfliste', long: 'Dorfliste' }, LOCAL[4], PARTIES[0]]
		}
	].map((e): Election => ({
		...e,
		type: ORTSCHAFTSRAT,
		date: '2022-10-16',
		gemeinden: [GEMEINDEN[3]],
		votetypes: ONE_VOTE,
		swing: e.lists.map(() => 0)
	})),
	{
		id: 71,
		type: BUERGERENTSCHEID,
		date: '2023-03-05',
		title: 'Bürgerentscheid Musterhalle',
		question: 'Sind Sie für den Bau der Musterhalle?',
		gemeinden: [GEMEINDEN[4]],
		lists: [
			{ name: 'Ja', long: 'Ja', color: '#1821c7', weight: 60 },
			{ name: 'Nein', long: 'Nein', color: '#ffcc66', weight: 40 }
		],
		votetypes: ONE_VOTE,
		swing: [0, 0]
	},
	{
		// Named after the Ortschaft only, as some are: "Musterweiler - Herrenberg".
		id: 63,
		type: ORTSCHAFTSRAT,
		date: '2024-06-09',
		title: 'Musterweiler',
		gemeinden: [GEMEINDEN[3]],
		lists: [LOCAL[4], PARTIES[0]],
		votetypes: ONE_VOTE,
		swing: [0, 0]
	}
];

/** Crawled before the specs run. The Europawahl is left for the spec that crawls through the admin page,
 * the Regionalwahl, the Ortschaften and a mayor for recrawl.spec.ts. A runoff comes with its first round. */
export const SEEDED = ELECTIONS.filter(
	(e) =>
		![EUROPA, REGIONALWAHL, ORTSCHAFTSRAT].includes(e.type) &&
		e.date !== '2017-09-24' &&
		e.date !== '2023-10-15' &&
		!e.heldOn
);

export const electionOf = (type: number, date: string) =>
	ELECTIONS.find((e) => e.type === type && e.date === date)!;

/** 0…1, always the same for the same key (FNV-1a). */
function noise(key: string): number {
	let h = 2166136261;
	for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	return ((h >>> 0) % 10_000) / 10_000;
}

export const SEATS = 12;
const CANDIDATES = 6;
/** Ballot order of each list's six candidates. Not by name: alphabetical lists are left out of the
 * Listenspringer analysis. */
const BALLOT_ORDER = [4, 1, 6, 2, 5, 3];
/** The last one on the ballot gets the most votes, so every list with a seat has a Listenspringer. */
const PERSONAL_WEIGHT = [20, 18, 14, 12, 10, 26];

/** Musterliste's candidates are in alphabetical order, the one list the analysis must skip. */
export const ALPHABETICAL_LIST = 'Musterliste';

/** The first three on the FDP's ballot for the council of Konstanz: two that only "sen." and "jun."
 * tell apart, and one that is also known without it. */
export const SUFFIXED = {
	place: GEMEINDEN[7],
	list: 3,
	names: [
		'Max Mustermann-KN4F sen.',
		'Max Mustermann-KN4F jun.',
		'Erika Mustermann-KN4T jun.'
	] as const
};

export function candidatesOf(place: { code: string }, listIndex: number, lists: Liste[]): string[] {
	const order = lists[listIndex].name === ALPHABETICAL_LIST ? [1, 2, 3, 4, 5, 6] : BALLOT_ORDER;
	const names = order.map(
		(n) => `${n % 2 ? 'Max' : 'Erika'} Mustermann-${place.code}${listIndex + 1}${n}`
	);
	return place.code === SUFFIXED.place.code && listIndex === SUFFIXED.list
		? [...SUFFIXED.names, ...names.slice(3)]
		: names;
}

export interface StationResult {
	eligible: number | null;
	voters: number;
	invalid: number;
	validBallots: number;
	votes: number;
	lists: {
		list: Liste;
		label: string;
		long: string;
		votes: number;
		candidates: { name: string; votes: number }[];
	}[];
}

/** One polling station's result. A Gemeinderat or Kreistag ballot has several votes. */
export function stationResult(
	e: Election,
	gemeinde: Gemeinde,
	station: Gemeinde['stations'][number],
	votetype: number
): StationResult {
	const key = `${e.id}|${gemeinde.rs}|${station.id}`;
	const personal = [GEMEINDERAT, KREISTAG, ORTSCHAFTSRAT].includes(e.type);
	const eligible = station.postal ? null : 1500 + Math.round(noise(key) * 500);
	const voters = Math.round((eligible ?? 800) * (0.55 + noise(key + 'turnout') * 0.1));
	const invalid = Math.round(voters * 0.02);
	const validBallots = voters - invalid;

	const weights = e.lists.map((l, i) => {
		const green = l.name === 'GRÜNE' ? gemeinde.green : 0;
		const local = noise(`${key}|${l.name}|${votetype}`) * 4;
		return Math.max(2, l.weight + e.swing[i] + green + local);
	});
	const sum = weights.reduce((a, b) => a + b, 0);
	const total = validBallots * (personal ? SEATS - 2 : 1);

	const place = e.type === KREISTAG ? { code: 'KT' + gemeinde.ags.slice(2, 5) } : gemeinde;
	const wahlkreis =
		e.type === LANDTAG &&
		wahlkreisOf(
			GEMEINDEN.find((x) => x.rs === gemeinde.rs)!,
			station
		);
	let left = total;
	const lists = e.lists.map((list, i) => {
		const votes = i === e.lists.length - 1 ? left : Math.round((total * weights[i]) / sum);
		left -= votes;
		let personLeft = votes;
		const candidates = personal
			? candidatesOf(place, i, e.lists).map((name, c) => {
					const own =
						c === CANDIDATES - 1 ? personLeft : Math.round(votes * (PERSONAL_WEIGHT[c] / 100));
					personLeft -= own;
					return { name, votes: own };
				})
			: [];
		// Erststimmen go to a person: "Mustermann-BB1, CDU", with the full name in the long label.
		const person =
			e.type === LANDTAG
				? `Mustermann-W${wahlkreis}K${i + 1}`
				: `Mustermann-${gemeinde.code}${i + 1}`;
		return (e.type === BUNDESTAG || e.type === LANDTAG) && votetype === 0
			? {
					list,
					label: `${person}, ${list.name}`,
					long: `${i % 2 ? 'Erika' : 'Max'} ${person}, ${list.long}`,
					votes,
					candidates
				}
			: { list, label: list.name, long: list.long, votes, candidates };
	});
	return { eligible, voters, invalid, validBallots, votes: total, lists };
}

/** Votes per list over some Gemeinden, as the map adds them up. */
export function totals(e: Election, gemeinden: Gemeinde[], votetype = 0) {
	const votes = new Map<string, number>();
	let all = 0;
	for (const x of gemeinden)
		for (const s of x.stations) {
			const r = stationResult(e, x, s, votetype);
			all += r.votes;
			for (const l of r.lists) votes.set(l.list.name, (votes.get(l.list.name) ?? 0) + l.votes);
		}
	return {
		votes,
		share: (name: string) => ((votes.get(name) ?? 0) / all) * 100,
		strongest: [...votes].sort((a, b) => b[1] - a[1]).map(([name]) => name)
	};
}

/** One Gemeinde's figures over all its stations, as its result page gives them. */
export function whole(e: Election, gemeinde: Gemeinde) {
	const sum = { eligible: 0, voters: 0, invalid: 0, valid: 0 };
	for (const s of gemeinde.stations) {
		const r = stationResult(e, gemeinde, s, 0);
		sum.eligible += r.eligible ?? 0;
		sum.voters += r.voters;
		sum.invalid += r.invalid;
		sum.valid += r.votes;
	}
	return { ...sum, votes: totals(e, [gemeinde]).votes };
}

/** The same Gemeinden with only their postal or only their other Wahlbezirke, for `totals`. */
export const onlyBallots = (kind: 'urne' | 'brief', gemeinden: Gemeinde[]): Gemeinde[] =>
	gemeinden.map((x) => ({
		...x,
		stations: x.stations.filter((s) => s.postal === (kind === 'brief'))
	}));

/** The elected, most votes first: seats by D'Hondt, within a list by personal votes. */
export function elected(e: Election, gemeinden: Gemeinde[]): { list: string; name: string }[] {
	const people = new Map<string, Map<string, number>>();
	for (const x of gemeinden)
		for (const s of x.stations)
			for (const l of stationResult(e, x, s, 0).lists) {
				const list = people.get(l.list.name) ?? new Map<string, number>();
				people.set(l.list.name, list);
				for (const c of l.candidates) list.set(c.name, (list.get(c.name) ?? 0) + c.votes);
			}
	const { votes } = totals(e, gemeinden);
	const quotients = [...votes].flatMap(([list, v]) =>
		Array.from({ length: CANDIDATES }, (_, i) => ({ list, q: v / (i + 1) }))
	);
	const seats = new Map<string, number>();
	for (const { list } of quotients.sort((a, b) => b.q - a.q).slice(0, SEATS))
		seats.set(list, (seats.get(list) ?? 0) + 1);
	return [...seats].flatMap(([list, n]) =>
		[...people.get(list)!]
			.sort((a, b) => b[1] - a[1])
			.slice(0, n)
			.map(([name]) => ({ list, name }))
	);
}

/** Votes that are only on komm.one's result pages (since 2026), which the seeding doesn't know of.
 * See fake-result-pages.ts. */
export interface PageVote extends Election {
	/** The number in the page's address; the crawler tries 0 to 2. */
	slot: string;
	/** Static HTML, or the app that loads JSON. */
	app: boolean;
}

const onPage = (
	e: Pick<PageVote, 'id' | 'type' | 'date' | 'title' | 'question' | 'slot' | 'app'>,
	gemeinde: Gemeinde,
	options: [name: string, weight: number][]
): PageVote => ({
	...e,
	gemeinden: [gemeinde],
	lists: options.map(([name, weight], i) => ({
		name,
		long: name,
		color: ['#8a7f6d', '#1821c7', '#ffcc66'][i],
		weight
	})),
	votetypes: ONE_VOTE,
	swing: options.map(() => 0)
});

const MAYOR_PAGE = { type: BUERGERMEISTER, title: 'Bürgermeisterwahl' };
export const PAGE_VOTES = {
	/** Without a majority. */
	first: onPage({ ...MAYOR_PAGE, id: 81, date: '2026-04-12', slot: '1', app: false }, LEONBERG, [
		['Mustermann-OB1, Max', 40],
		['Mustermann-OB2, Erika', 35],
		['Mustermann-OB3, Kim', 25]
	]),
	/** Two weeks later, and not called a runoff. */
	runoff: onPage({ ...MAYOR_PAGE, id: 82, date: '2026-04-26', slot: '0', app: true }, LEONBERG, [
		['Mustermann-OB1, Max', 45],
		['Mustermann-OB2, Erika', 55]
	]),
	/** At an address that can't be guessed. */
	question: onPage(
		{
			id: 83,
			type: BUERGERENTSCHEID,
			date: '2026-04-26',
			title: 'Bürgerentscheid Musterbad',
			question: 'Soll das Musterbad saniert werden?',
			slot: '01-2026',
			app: false
		},
		BOEBLINGEN,
		[
			['Ja', 60],
			['Nein', 40]
		]
	)
};
/** The path of its page on komm.one. */
export const pagePath = (e: PageVote) =>
	`/2${e.gemeinden[0].ags[2]}/produktion/${e.gemeinden[0].ags.slice(1)}/${e.slot}/${e.date.replaceAll('-', '')}/${e.type === BUERGERMEISTER ? 'buergermeisterwahl_gemeinde' : 'buergerentscheid'}/`;
