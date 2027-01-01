/**
 * The two Landtagswahlen that don't come from komm.one's API, in the formats of the real files:
 *
 * - 2021: the static "html5" export of the votemanager software (html5OpenData.ts). Each Gemeinde here
 *   takes another way through the importer, see `html5File`.
 * - 2026: the Statistisches Landesamt's CSV and a result page per Wahlkreis (statistikBw.ts).
 */
import {
	BOEBLINGEN,
	FREIBURG,
	GEMEINDEN,
	GOEPPINGEN,
	HERRENBERG,
	KARLSRUHE,
	LANDTAG,
	LEONBERG,
	STUTTGART,
	electionOf,
	inWahlkreis,
	stationResult,
	totals,
	wahlkreisOf,
	type Gemeinde
} from './data.ts';

type Station = Gemeinde['stations'][number];
const ltw21 = electionOf(LANDTAG, '2021-03-14');
const ltw26 = electionOf(LANDTAG, '2026-03-08');

const entities = (s: string) =>
	s.replace(/[äöüÄÖÜß]/g, (c) =>
		c === 'ß' ? '&szlig;' : `&${{ ä: 'a', ö: 'o', ü: 'u', Ä: 'A', Ö: 'O', Ü: 'U' }[c]}uml;`
	);
const csv = (rows: Record<string, string | number>[]) =>
	[Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((r) => r.join(';')).join('\r\n');
const stationsOf = (gemeinde: Gemeinde, wk?: number) =>
	gemeinde.stations.filter((s) => wk === undefined || wahlkreisOf(gemeinde, s) === wk);
/** "006-11 Musterhalle 1" → "006-11" */
const nr = (s: Station) => s.name.split(' ')[0];
const wahlkreiseOf = (gemeinde: Gemeinde) => [
	...new Set(gemeinde.stations.map((s) => wahlkreisOf(gemeinde, s)))
];

/** Votes per list and its candidate in one Wahlkreis. */
function wahlkreis(e: typeof ltw21, wk: number, gemeinden = e.gemeinden) {
	const part = inWahlkreis(wk, gemeinden);
	const home = part.find((x) => x.stations.length > 0)!;
	const candidates = stationResult(e, home, home.stations[0], 0).lists.map(
		(l) => l.long.split(', ')[0]
	);
	return { part, candidates };
}

// ---- 2021: html5 export ------------------------------------------------------------------------

const TITLE = ltw21.title;
/** Ballot columns; D5 ran somewhere else only and stays empty. */
const COLUMNS = [1, 2, 3, 4, 6];
const padded = (wk: number) => String(wk).padStart(2, '0');
const PAGE = 'Landtagswahl_BW_2021_Land_BW_172_Stadt_Musterstadt.html';
const wahlkreisPage = (wk: number) =>
	`Landtagswahl_BW_2021_Land_BW_172_Wahlkreis_Wahlkreis_${padded(wk)}_Muster.html`;
const wahlkreisCsv = (wk: number) =>
	`Open-Data-Landtagswahl-BW-2021-Bezirke-_Wahlkreis-${padded(wk)}_.csv`;

const indexPage = (behoerde: string) =>
	`<div class="header_title" >14.03.2021</div><div class="header_subtitle" >${entities(behoerde)}</div>
<div class="dropdown-menu" ><a href="${PAGE}"  class="dropdown-item" >${TITLE}</a></div>
<a href="OpenDataInfo.html"  class="nav-link" >OpenData-Info</a>`;

const infoPage = (files: [ebene: string, url: string][]) =>
	`<table><tr><th>Wahl</th><th>Datei</th></tr>${files
		.map(
			([ebene, url]) =>
				`<tr><td>${TITLE}</td>\n<td><a href="${url}"  target="_blank"  title="${ebene}" >${url}</a></td></tr>`
		)
		.join('\n')}</table>`;

const resultRow = (label: string, color: string, votes: number) => `<tr >
<td style="vertical-align:middle" ><div style="width:10px;height:10px;background-color: ${color};border:solid 1px #dadada" ></div></td>
<td>${entities(label)}</td>
<td class="text-right" ><nobr>${votes.toLocaleString('de-DE')}</nobr></td></tr>`;

/** With a Wahlkreis, its candidates ("Mustermann-W5K1, CDU"); without, just the parties. */
function resultPage(gemeinden: Gemeinde[], wk?: number) {
	const part = wk === undefined ? gemeinden : inWahlkreis(wk, gemeinden);
	const { votes } = totals(ltw21, part);
	return ltw21.lists
		.map((l, i) =>
			resultRow(
				wk === undefined ? l.name : `Mustermann-W${wk}K${i + 1}, ${l.name}`,
				l.color,
				votes.get(l.name)!
			)
		)
		.join('\n');
}
const wahlkreisLinks = (wks: number[]) =>
	wks.map((wk) => `<a href="${wahlkreisPage(wk)}">Wahlkreis ${wk}</a>`).join('\n');

const stationCsv = (gemeinde: Gemeinde, stations: Station[]) =>
	csv(
		stations.map((s) => {
			const r = stationResult(ltw21, gemeinde, s, 0);
			return {
				datum: '14.03.2021',
				wahl: TITLE,
				ags: gemeinde.ags,
				'gebiet-nr': nr(s),
				'gebiet-name': s.name,
				A: r.eligible ?? 0,
				B: r.voters,
				B1: s.postal ? r.voters : 0,
				C: r.invalid,
				D: r.votes,
				...Object.fromEntries(
					[1, 2, 3, 4, 5, 6].map((c) => [`D${c}`, r.lists[COLUMNS.indexOf(c)]?.votes ?? ''])
				)
			};
		})
	);

/** A file of `<ags>/html5/`, or null. */
export function html5File(ags: string, file: string): string | null {
	// Göppingen has no export of its own, only its Landkreis's.
	if (ags === '08117000') {
		const gp = GOEPPINGEN;
		return (
			{
				'index.html': indexPage('Landkreis Göppingen'),
				'OpenDataInfo.html': infoPage([
					['Gemeinde', 'gemeinden.csv'],
					['Bezirke (Wahlkreis: 10)', wahlkreisCsv(10)]
				]),
				'gemeinden.csv': csv([{ ags: gp.ags, 'gebiet-nr': '', 'gebiet-name': `Stadt ${gp.name}` }]),
				[wahlkreisCsv(10)]: stationCsv(gp, gp.stations),
				[PAGE]: wahlkreisLinks([10]),
				[wahlkreisPage(10)]: resultPage([gp], 10)
			}[file] ?? null
		);
	}

	const gemeinde = [BOEBLINGEN, LEONBERG, HERRENBERG, STUTTGART, FREIBURG, KARLSRUHE].find(
		(x) => x.ags === ags
	);
	if (!gemeinde) return null;
	const all = wahlkreiseOf(gemeinde);
	// Freiburg publishes only the second Wahlkreis's stations; the rest must be in the first.
	const wks = all.length === 1 ? [] : gemeinde === FREIBURG ? [47] : all;
	if (file === 'OpenDataInfo.html')
		return infoPage([
			['Wahlbezirk', 'wahlbezirke.csv'],
			...wks.map((wk): [string, string] => [`Bezirke (Wahlkreis: ${padded(wk)})`, wahlkreisCsv(wk)])
		]);
	for (const wk of wks) {
		if (file === wahlkreisCsv(wk)) return stationCsv(gemeinde, stationsOf(gemeinde, wk));
		// Not every page links every Wahlkreis: each links the next one.
		if (file === wahlkreisPage(wk))
			return resultPage([gemeinde], wk) + wahlkreisLinks(wks.filter((x) => x === wk + 1));
	}
	// Karlsruhe is on the API, which knows nothing of Wahlkreise; only the lists above are used.
	if (gemeinde === KARLSRUHE) return null;
	if (file === 'index.html') return indexPage(`Stadt ${gemeinde.name}`);
	if (file === 'wahlbezirke.csv') return stationCsv(gemeinde, gemeinde.stations);
	if (file === 'opendata-wahllokale.csv')
		return csv(
			gemeinde.stations.map((s) => ({
				'Bezirk-Nr': nr(s),
				'Bezirk-Art': s.postal ? 'B' : 'W',
				'Wahlraum-Adresse': s.postal ? '' : `Musterweg 2, 12345 ${gemeinde.name}`,
				'Wahlraum-Barrierefrei': s.postal ? '' : 'ja'
			}))
		);
	if (file !== PAGE) return null;
	// Herrenberg's page is empty, its candidates must come from Leonberg in the same Wahlkreis.
	if (gemeinde === HERRENBERG) return '<table></table>';
	return all.length === 1
		? resultPage([gemeinde], all[0])
		: resultPage([gemeinde]) + wahlkreisLinks(wks.slice(0, 1));
}

// ---- 2026: Statistisches Landesamt -------------------------------------------------------------

/** D22 is whoever runs without a Landesliste; the last list of data.ts stands for that. */
const firstVote = (i: number) => (i === 5 ? 'D22' : `D${i + 1}`);
const wahlkreise26 = [...new Set(GEMEINDEN.flatMap(wahlkreiseOf))];

function statistikRow(
	wk: number,
	kind: string,
	name: string,
	gemeinde: { ags: string; name: string } | null,
	gebietsnummer: string,
	sums: {
		eligible: number;
		voters: number;
		invalid: [number, number];
		votes: [number, number];
		lists: number[][];
	}
) {
	return {
		Wahlkreisnummer: wk,
		Wahlkreisname: `${padded(wk)} - Musterkreis`,
		AGS: gemeinde?.ags ?? '',
		Gemeindename: gemeinde ? `"${gemeinde.name}"` : '',
		Gebietsnummer: gebietsnummer,
		Gebietsart: kind,
		Gebietsname: name,
		'Wahlberechtigte gesamt (A)': sums.eligible,
		'Waehler gesamt (B)': sums.voters,
		'Erststimmen ungueltige (C)': sums.invalid[0],
		'Erststimmen gueltige (D)': sums.votes[0],
		...Object.fromEntries(sums.lists[0].map((v, i) => [firstVote(i), v])),
		'Zweitstimmen ungueltige (E)': sums.invalid[1],
		'Zweitstimmen gueltige (F)': sums.votes[1],
		...Object.fromEntries(sums.lists[1].map((v, i) => [`F${i + 1}`, v]))
	};
}

function sumOf(stations: [Gemeinde, Station][]) {
	const rs = stations.map(([x, s]) => [0, 1].map((v) => stationResult(ltw26, x, s, v)));
	const sum = (f: (r: (typeof rs)[number]) => number) => rs.reduce((n, r) => n + f(r), 0);
	return {
		eligible: sum((r) => r[0].eligible ?? 0),
		voters: sum((r) => r[0].voters),
		invalid: [sum((r) => r[0].invalid), sum((r) => r[1].invalid)] as [number, number],
		votes: [sum((r) => r[0].votes), sum((r) => r[1].votes)] as [number, number],
		lists: [0, 1].map((v) => ltw26.lists.map((_, i) => sum((r) => r[v].lists[i].votes)))
	};
}
const stationsIn = (wk: number) =>
	GEMEINDEN.flatMap((x) => stationsOf(x, wk).map((s): [Gemeinde, Station] => [x, s]));

/** A file of `/ltw26/`, or null. */
export function statistikFile(file: string): string | null {
	if (file === 'ltw26-ergebnisse.csv')
		return csv([
			...wahlkreise26.map((wk) =>
				statistikRow(
					wk,
					'WAHLKREIS',
					`${padded(wk)} - Musterkreis`,
					null,
					String(wk),
					sumOf(stationsIn(wk))
				)
			),
			...wahlkreise26.flatMap((wk) =>
				stationsIn(wk).map(([x, s]) =>
					statistikRow(
						wk,
						s.postal ? 'BRIEFWAHLBEZIRK' : 'URNENWAHLBEZIRK',
						s.name.slice(nr(s).length + 1),
						x,
						// Stuttgart numbers them its own way, the others with their ags in front.
						x === STUTTGART ? `${nr(s)} (${x.ags}-${nr(s)})` : `${x.ags}-${nr(s)}`,
						sumOf([[x, s]])
					)
				)
			),
			// Counted for several small Gemeinden together: belongs to none of them, must be left out.
			statistikRow(
				5,
				'BRIEFWAHLBEZIRK',
				'Gemeinsame Briefwahl',
				{ ags: 'BW', name: '' },
				'BW-1',
				sumOf([[BOEBLINGEN, BOEBLINGEN.stations[0]]])
			)
		]);

	const wk = Number(/^ergebnispraesentation_wahlkreis_(\d+)\.html$/.exec(file)?.[1]);
	if (!wahlkreise26.includes(wk)) return null;
	const { lists } = sumOf(stationsIn(wk));
	const { candidates } = wahlkreis(ltw26, wk);
	const rows = ltw26.lists.map((l, i) => {
		const [first, last] = candidates[i].split(' ');
		const cell = (sort: string | number, text = sort) =>
			`<td class="tableexport-string" data-sort="${sort}"> ${text}</td>`;
		return `<tr><th class="tableexport-string" scope="row" data-sort=""><span class="partei__farbe" style="color: ${l.color}"></span>
<span class="partei__name"><abbr title="${l.long}">${l.name}</abbr></span></th>
${cell(`${last}, ${first}`)}${cell(lists[0][i])}${cell('')}${cell('')}${cell(lists[1][i])}${cell('')}${cell('')}</tr>`;
	});
	return `<table class="tablesaw">
<tr data-sort-method="none"><th scope="row" data-sort="Wahlberechtigte"> Wahlberechtigte</th><td data-sort=""></td></tr>
${rows.join('\n')}</table><table><tr></tr></table>`;
}
