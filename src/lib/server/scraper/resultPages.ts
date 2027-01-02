/**
 * komm.one's result pages since 2026. They replaced the JSON API that localVotes.ts reads, which got its
 * last Bürgermeisterwahl in January 2026. There is no index of them: an address is made of the Gemeinde,
 * a number ("slot"), the day and the kind of vote, and either exists or doesn't.
 *
 * Two kinds of page sit behind the same addresses: static HTML, and an app that loads the same content as
 * JSON. Both are read into a `ResultPage`, and that into what `local_vote` stores.
 */
import { gunzipSync } from 'node:zlib';
import { and, asc, eq, isNotNull, lt } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { elections, localVote } from '#lib/server/db/schema.ts';
import { BUERGERENTSCHEID, BUERGERMEISTERWAHL } from '#lib/electionTypeId.ts';
import { electedMayor, isPerson } from '#lib/localVote.ts';
import {
	DEFAULT_PARALLEL,
	formatDateForUrl,
	padAgs,
	progressEvery,
	runWithConcurrency,
	type Logger
} from './client';
import { decodeEntities } from './html5OpenData';
import { storeLocalVote, type LocalVoteResult } from './localVotes';
import { isRunoff } from './ownElections';
import { parseGermanNumber } from './results';

type Db = typeof DbType;
type City = { rs: number; ags: number; name: string | null };

export const ROOT = process.env.KOMM_ONE_URL || 'https://wahlergebnisse.komm.one';
/** The first day with such pages, and the last month in which the API got new votes. */
export const RESULT_PAGES_SINCE = '2026-01-01';
export const API_UNTIL = '2026-01-31';
/** Nearly all pages are in one of these; the others need their address typed in (`importResultPage`). */
const SLOTS = [0, 1, 2];
const KINDS: Record<number, string> = {
	[BUERGERMEISTERWAHL]: 'buergermeisterwahl_gemeinde',
	[BUERGERENTSCHEID]: 'buergerentscheid'
};
/** Most of them are 404s without a body. */
const PROBES_PER_WORKER = 4;
const TIMEOUT_MS = 30_000;
const MAX_BYTES = 20 * 1024 * 1024;

export interface ResultPage {
	title: string;
	/** "Amtliches Endergebnis", "Zwischenergebnis … Ausgezählte Gebiete: 3 von 15", "Kein Eingang". */
	status: string;
	/** Everything written above the table, which is where the quorum is. */
	text: string;
	/** In %, as published. */
	turnout: number | null;
	/** The table of votes: its headings, and its rows with the colour of the first cell. */
	heads: string[];
	rows: { cells: string[]; color: string | null }[];
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
const textOf = (html: string) => clean(decodeEntities(html.replace(/<[^>]*>/g, ' ')));
const isVoteTable = (heads: string[]) => heads[1] === 'Stimmen' && !/^Stichwahl/.test(heads[0]);

export function readHtmlPage(html: string): ResultPage | null {
	const title = /<h1[^>]*class="wahl__name"[^>]*>([\s\S]*?)<\/h1>/.exec(html);
	if (!title) return null;
	const parts = (source: string, tag: string) =>
		[...source.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
	const headsIn = (source: string) =>
		[...source.matchAll(/<th\b[^>]*scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]));
	const table = parts(html, 'table').find((t) => isVoteTable(headsIn(t)));
	const turnout = /class="js-wahlbeteiligung__number"[^>]*data-to="([\d.]+)"/.exec(html);
	return {
		title: textOf(title[1]),
		status: [...html.matchAll(/<p class="stand">([\s\S]*?)<\/p>/g)]
			.slice(0, 2)
			.map((m) => textOf(m[1]))
			.join(', '),
		text: textOf(html.slice(0, html.indexOf('<table'))),
		turnout: turnout ? Number(turnout[1]) : null,
		heads: table ? headsIn(table) : [],
		rows: (table ? parts(table, 'tr') : [])
			.map((tr) => ({
				cells: [...tr.matchAll(/<(td|th)\b(?![^>]*scope="col")[^>]*>([\s\S]*?)<\/\1>/g)].map((m) =>
					textOf(m[2])
				),
				color: /partei__farbe"\s+style="color:\s*(#[0-9a-f]{6})/i.exec(tr)?.[1] ?? null
			}))
			.filter((r) => r.cells.length > 1)
	};
}

type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
const isObject = (v: unknown): v is JsonObject =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** "Minified" pages only hold what differs from a template, in the same structure. */
function fill(template: Json | undefined, own: Json): Json {
	if (Array.isArray(template) && Array.isArray(own))
		// Plain values in a list aren't left out but blanked: there the template's counts.
		return own.map((v, i) =>
			isObject(v) || Array.isArray(v) ? fill(template[i], v) : (template[i] ?? v)
		);
	if (isObject(template) && isObject(own)) {
		const merged: JsonObject = { ...template };
		for (const [key, v] of Object.entries(own)) merged[key] = fill(template[key], v);
		return merged;
	}
	return own;
}

/** `file` is the JSON an app page loads, `order` the place of the whole Gemeinde's page in it. */
export function readAppPage(file: unknown, order: number): ResultPage | null {
	type Widget = { type?: string; header?: string; components?: { component?: JsonObject }[] };
	type Page = {
		titleFooter?: { title?: string };
		contentWidgetRows?: { cards?: { widget?: JsonObject }[] }[];
		headerWidgets?: Json[];
	};
	let page: Page | undefined;
	let templates: JsonObject = {};
	if (Array.isArray(file)) page = file[order]?.page;
	else if (isObject(file) && Array.isArray(file.content)) {
		const t = file.templates as
			{ widgets?: JsonObject; pages?: { page?: JsonObject }[] } | undefined;
		templates = t?.widgets ?? {};
		const own = (file.content as unknown as { page?: JsonObject }[][])[0]?.[order]?.page;
		if (own) page = fill(t?.pages?.[0]?.page, own) as Page;
		// The cards are matched by their id below, not by their place.
		if (page && own) page.contentWidgetRows = own.contentWidgetRows as Page['contentWidgetRows'];
	}
	if (!page) return null;
	const widgets = (page.contentWidgetRows ?? [])
		.flatMap((r) => r.cards ?? [])
		.flatMap((c) => (c.widget ? [fill(templates[String(c.widget.id)], c.widget) as Widget] : []));
	const components = widgets.flatMap((w) =>
		(w.components ?? []).flatMap((c) => (c.component ? [{ w, c: c.component }] : []))
	);

	type Cell = {
		content?: string | null;
		politicalParty?: { name?: string; color?: string } | null;
	};
	type Table = {
		caption?: { subHeaders?: string[] };
		columnGroups?: { header?: string }[];
		bodyRows?: { cells: Cell[] }[];
		footerRows?: { cells: Cell[] }[];
	};
	const headsOf = (t: Table) => (t.columnGroups ?? []).map((g) => clean(g.header ?? ''));
	const table = components.map(({ c }) => c as Table).find((t) => isVoteTable(headsOf(t)));
	// The colours are in the diagram if not in the table.
	const colors = new Map<string, string>();
	for (const { c } of components) {
		const series = (c.dataModel as { dataSeries?: { dataSets?: JsonObject[] }[] } | undefined)
			?.dataSeries;
		for (const set of series?.[0]?.dataSets ?? [])
			if (typeof set.color === 'string') colors.set(clean(String(set.label)), set.color);
	}
	const turnout = components.find(({ w }) => w.type === 'WAHLBETEILIGUNG')?.c.valueEndCountingAt;
	return {
		title: clean(
			(page.titleFooter?.title ?? '').replace(/^Ergebnisse /, '').replace(/ in (?!.* in ).*$/, '')
		),
		status: clean((table?.caption?.subHeaders ?? []).join(', ')),
		text: clean(
			components
				.filter(({ w }) => w.type === 'TEXT')
				.map(({ w, c }) => `${w.header ?? ''} ${JSON.stringify(c.paragraphs ?? '')}`)
				.join(' ')
		),
		turnout: turnout ? Number(turnout) : null,
		heads: table ? headsOf(table) : [],
		rows: [...(table?.bodyRows ?? []), ...(table?.footerRows ?? [])].map(({ cells }) => {
			const party = cells[0]?.politicalParty;
			const name = clean(cells[0]?.content || party?.name || '');
			return {
				cells: [name, ...cells.slice(1).map((c) => clean(c.content ?? ''))],
				color: party?.color ?? colors.get(name) ?? null
			};
		})
	};
}

/** "Dr. Mustermann, Max" → "Dr. Max Mustermann", as the API wrote them. */
export function firstNameFirst(name: string): string {
	const m = /^((?:(?:Prof|Dr)\.\s*)*)([^,]+), ([^,]+)$/.exec(name);
	return m ? clean(`${m[1]} ${m[3]} ${m[2]}`) : name;
}

const FIGURES =
	/^(Wahlberechtigte|Stimmberechtigte|Wählende|Abstimmende|(Ung|G)ültige Stimmen|Quorum)/;

/** Null while there is no result. */
export function resultOf(page: ResultPage, electionTypeId: number): LocalVoteResult | null {
	const number = (label: RegExp) =>
		parseGermanNumber(page.rows.find((r) => label.test(r.cells[0]))?.cells[1]);
	const valid = number(/^Gültige Stimmen/);
	if (!valid) return null;
	const question = electionTypeId === BUERGERENTSCHEID;
	const options: LocalVoteResult['options'] = [];
	for (const { cells, color } of page.rows) {
		if (FIGURES.test(cells[0])) continue;
		const name = question ? cells[0] : firstNameFirst(cells[0]);
		const votes = parseGermanNumber(cells[1]) ?? 0;
		// Everyone written in by hand is a line of their own there: "Sonstiger Bewerber", again and again.
		const same = isPerson(name) ? undefined : options.find((o) => o.name === name);
		if (same) same.votes += votes;
		else if (votes > 0 || isPerson(name)) options.push({ name, votes, color });
	}
	const invalid = number(/^Ungültige Stimmen/);
	const counted = /(\d+) von (\d+)/.exec(page.status);
	const quorum = /Quorums sind ([\d.]+) /.exec(page.text)?.[1];
	return {
		question: question ? page.heads[0] || null : null,
		quorum: number(/^Quorum/) ?? parseGermanNumber(quorum),
		eligible: number(/^(Wahl|Stimm)berechtigte/),
		voters: number(/^(Wählende|Abstimmende)/) ?? (invalid === null ? null : valid + invalid),
		turnout: page.turnout,
		invalid,
		valid,
		options,
		complete: counted ? counted[1] === counted[2] : !/Zwischenergebnis/.test(page.status)
	};
}

async function get(url: string): Promise<Buffer | null> {
	const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) });
	if (res.status === 404) return null;
	if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
	if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error(`${url}: too large`);
	const body = Buffer.from(await res.arrayBuffer());
	return body[0] === 0x1f && body[1] === 0x8b
		? gunzipSync(body, { maxOutputLength: MAX_BYTES })
		: body;
}

/** Reads the page at `base` (an address up to and including its last slash). */
async function readPage(base: string): Promise<ResultPage | null> {
	const html = (await get(`${base}index.html`))?.toString('utf8');
	if (!html) return null;
	if (!html.includes('id="app"')) return readHtmlPage(html);
	type Meta = {
		metaDataFilePointer?: string;
		indexJsonName?: string;
		compressionType?: string;
		gebieteMap?: Record<string, { file: string; order: number }>;
	};
	const json = async <T>(name: string) => {
		const body = await get(`${base}${name}`);
		return body && (JSON.parse(body.toString('utf8')) as T);
	};
	// Names of files, never of paths elsewhere.
	const plain = (name: string) => /^[\w-]+$/.test(name);
	const index = await json<Meta>('index_metadata.json');
	const pointer = index?.metaDataFilePointer;
	const meta = pointer && plain(pointer) ? await json<Meta>(`${pointer}_metadata.json`) : index;
	const entry = meta?.gebieteMap?.[meta.indexJsonName ?? ''];
	if (!entry || !plain(entry.file)) return null;
	const suffix = meta!.compressionType?.startsWith('GZIP') ? '.json.gz' : '.json';
	return readAppPage(await json(`${entry.file}${suffix}`), entry.order);
}

const DAY_MS = 86_400_000;
/** A runoff is two to four weeks after the first round (§ 45 GemO). */
const RUNOFF_WITHIN_DAYS = 35;

/** Not every runoff is called one. Goes through all of a Gemeinde's, as the days aren't imported in order. */
async function markRunoffs(db: Db, rs: number) {
	const rounds = await db
		.select()
		.from(localVote)
		.where(and(eq(localVote.rs, rs), eq(localVote.electionType, BUERGERMEISTERWAHL)))
		.orderBy(asc(localVote.date));
	for (const v of rounds) {
		if (v.electionId > 0) continue; // The API names them.
		const runoff =
			isRunoff(v.title) ||
			rounds.some((first) => {
				const days = (Date.parse(v.date) - Date.parse(first.date)) / DAY_MS;
				return (
					days > 0 &&
					days <= RUNOFF_WITHIN_DAYS &&
					first.complete &&
					!first.runoff &&
					electedMayor(first) === null
				);
			});
		if (runoff === v.runoff) continue;
		v.runoff = runoff;
		const values = { ...v, id: undefined };
		await storeLocalVote(db, { rs, electionId: v.electionId }, values);
	}
}

/** `known`: the API has the result of this vote already. */
type Outcome = 'stored' | 'empty' | 'known' | 'not_found';

/** Reads and stores one page. */
async function importPage(
	db: Db,
	base: string,
	city: City,
	date: string,
	electionTypeId: number
): Promise<Outcome> {
	const page = await readPage(base);
	if (!page) return 'not_found';
	const result = resultOf(page, electionTypeId);
	if (!result) return 'empty';
	const sourceUrl = `${base}index.html`;
	const ofGemeinde = await db.select().from(localVote).where(eq(localVote.rs, city.rs));
	if (
		ofGemeinde.some((v) => v.electionId > 0 && v.date === date && v.electionType === electionTypeId)
	)
		return 'known';
	let electionId = ofGemeinde.find((v) => v.sourceUrl === sourceUrl)?.electionId;
	if (electionId === undefined) {
		// komm.one gives them no id any more. Negative, so never one of the API's.
		electionId = -(Number(formatDateForUrl(date)) * 100 + electionTypeId * 10);
		while (ofGemeinde.some((v) => v.electionId === electionId)) electionId--;
	}
	const key = { rs: city.rs, electionId };
	const kind = { electionType: electionTypeId, date };
	await db
		.insert(elections)
		.values({ ...key, ...kind, electionName: page.title })
		.onConflictDoNothing();
	await storeLocalVote(db, key, {
		...result,
		...kind,
		title: page.title,
		runoff: isRunoff(page.title),
		sourceUrl
	});
	if (electionTypeId === BUERGERMEISTERWAHL) await markRunoffs(db, city.rs);
	return 'stored';
}

const baseOf = (ags: string, slot: string | number, date: string, kind: string) =>
	`${ROOT}/${20 + Number(ags[2])}/produktion/${ags.slice(1)}/${slot}/${formatDateForUrl(date)}/${kind}/`;

/** Looks for the pages of one day in every given Gemeinde, and reads those found and those on record. */
export async function importResultPages(
	db: Db,
	cityList: City[],
	date: string,
	electionTypeId: number,
	log: Logger,
	parallel = DEFAULT_PARALLEL
) {
	const known = await db
		.select({ rs: localVote.rs, url: localVote.sourceUrl })
		.from(localVote)
		.where(
			and(
				eq(localVote.date, date),
				eq(localVote.electionType, electionTypeId),
				lt(localVote.electionId, 0),
				isNotNull(localVote.sourceUrl)
			)
		);
	let [searched, stored, failed] = [0, 0, 0];
	const every = progressEvery(cityList.length);
	await runWithConcurrency(cityList, parallel * PROBES_PER_WORKER, async (city) => {
		const bases = new Set(
			known.filter((k) => k.rs === city.rs).map((k) => k.url!.replace(/index\.html$/, ''))
		);
		try {
			for (const slot of SLOTS) {
				const base = baseOf(padAgs(city.ags), slot, date, KINDS[electionTypeId]);
				const res = await fetch(`${base}index.html`, {
					method: 'HEAD',
					redirect: 'error',
					signal: AbortSignal.timeout(TIMEOUT_MS)
				});
				if (res.ok) bases.add(base);
				else if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
			}
			for (const base of bases) {
				const outcome = await importPage(db, base, city, date, electionTypeId);
				if (outcome === 'stored') stored++;
				else if (outcome !== 'known')
					log(`${city.name ?? city.rs}: kein Ergebnis auf ${base}index.html`, undefined, 'warn');
			}
		} catch (err) {
			failed++;
			log(
				`${city.name ?? city.rs}: ${err instanceof Error ? err.message : err}`,
				undefined,
				'warn'
			);
		}
		searched++;
		if (bases.size > 0 || searched % every === 0)
			log('', {
				level: 'city',
				index: searched,
				total: cityList.length,
				label: city.name ?? String(city.rs),
				rs: city.rs,
				cityStatus: bases.size > 0 ? 'done' : 'skipped'
			});
	});
	if (failed > 0 && failed === cityList.length)
		throw new Error('Die Ergebnisseiten von komm.one sind gerade nicht erreichbar.');
	log(`${stored} Ergebnisseiten gelesen, ${cityList.length} Gemeinden abgefragt`);
}

/** The parts of a page's address; null unless it is one of komm.one's pages of this kind. Only what this
 * returns is fetched, so nobody can make the server ask other addresses. */
export function parsePageUrl(url: string) {
	if (!url.startsWith(`${ROOT}/`)) return null;
	const m =
		/^\/2[1-4]\/produktion\/(8\d{6})\/([\w-]+)\/(\d{4})(\d\d)(\d\d)\/([\w-]+)(?:\/[\w.-]*)?(?:[?#].*)?$/.exec(
			url.slice(ROOT.length)
		);
	if (!m) return null;
	const date = `${m[3]}-${m[4]}-${m[5]}`;
	if (Number.isNaN(Date.parse(date)) || date < RESULT_PAGES_SINCE) return null;
	const electionTypeId = /entscheid/.test(m[6])
		? BUERGERENTSCHEID
		: /buergermeister/.test(m[6])
			? BUERGERMEISTERWAHL
			: null;
	if (electionTypeId === null) return null;
	return { ags: Number(m[1]), date, electionTypeId, base: baseOf(`0${m[1]}`, m[2], date, m[6]) };
}

/** Imports the one page at an address typed in by the admin. */
export async function importResultPage(
	db: Db,
	page: NonNullable<ReturnType<typeof parsePageUrl>>,
	city: City
): Promise<Outcome> {
	return importPage(db, page.base, city, page.date, page.electionTypeId);
}
