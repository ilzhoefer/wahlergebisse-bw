/**
 * Stands in for wahlergebnisse.komm.one: answers the crawler's requests from ./data.ts in the same JSON
 * (and, for a Landkreis, CSV) format, and 404 for everything else, which is also what the real one does
 * for a Gemeinde that publishes nothing. ./fake-landtag.ts has the two Landtagswahlen's other formats,
 * ./fake-result-pages.ts the pages since 2026.
 *
 * Run with: bun e2e/support/fake-komm-one.ts [port]
 */
import { createServer } from 'node:http';
import { html5File, statistikFile } from './fake-landtag.ts';
import { resultPage } from './fake-result-pages.ts';
import {
	BUERGERENTSCHEID,
	BUERGERMEISTER,
	BUNDESTAG,
	ELECTIONS,
	GEMEINDEN,
	GEMEINDERAT,
	KREISTAG,
	OPEN_DATA_GEMEINDE,
	ORTSCHAFTSRAT,
	elected,
	stationResult,
	whole,
	type Election,
	type Gemeinde
} from './data.ts';

const german = (n: number) => n.toLocaleString('de-DE');
const percent = (part: number, all: number) =>
	`${((part / all) * 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const row = (labelKurz: string, zahl: number, prozent?: string) => ({
	label: { labelKurz },
	zahl: german(zahl),
	prozent
});

const viaApi = (e: Election, gemeinde: Gemeinde) => (e.viaApi ?? e.gemeinden).includes(gemeinde);
const kreisOf = (ags: string) => ags.slice(0, 5) + '000';
const isKreisfrei = (ags: string) => ags.endsWith('000');

function termine(gemeinde: Gemeinde) {
	const dates = ELECTIONS.filter((e) => viaApi(e, gemeinde)).map((e) => e.date);
	return {
		termine: [...new Set(dates)].map((d) => ({ date: germanDate(d) }))
	};
}

const germanDate = (iso: string) => iso.split('-').reverse().join('.');

const termin = (elections: Election[], name: string) => ({
	datum_string: [elections[0].date, ...elections.flatMap((e) => e.heldOn ?? [])]
		.map(germanDate)
		.join(' / '),
	wahleintraege: elections.flatMap((e) =>
		e.votetypes.map((stimmentyp) => ({
			wahl: { id: e.id, titel: `${e.title} - ${name}` },
			stimmentyp,
			gebiet_link: { id: `ebene_gesamt_${e.id}` }
		}))
	)
});

const uebersicht = (gemeinde: Gemeinde) => ({
	tabelle: {
		zeilen: gemeinde.stations.map((s) => ({
			label: s.name,
			statusString: 'ausgezählt',
			link: { id: `ergebnis_ebene_6_id_${s.id}` }
		}))
	}
});

function ergebnis(
	e: Election,
	gemeinde: Gemeinde,
	station: Gemeinde['stations'][number],
	votetype: number
) {
	const r = stationResult(e, gemeinde, station, votetype);
	return {
		Komponente: {
			info: {
				tabelle: {
					zeilen: [
						...(r.eligible === null ? [] : [row('Wahlberechtigte', r.eligible)]),
						row('Wähler/-innen', r.voters, r.eligible ? percent(r.voters, r.eligible) : undefined),
						row('ungültige Stimmzettel', r.invalid),
						row('gültige Stimmzettel', r.validBallots),
						row('gültige Stimmen', r.votes)
					]
				}
			},
			tabelle: {
				zeilen: r.lists.map((l) => ({
					...row(l.label, l.votes, percent(l.votes, r.votes)),
					color: l.list.color,
					...(l.candidates.length && {
						sub_zeilen: l.candidates.map((c) => row(c.name, c.votes, percent(c.votes, r.votes)))
					})
				}))
			},
			grafik: {
				balken: r.lists.map((l) => ({ bezeichnung: l.label, bezeichnungAusfuehrlich: l.long }))
			}
		}
	};
}

/** The whole Gemeinde's result of a vote on a person or a question. */
function gesamtergebnis(e: Election, gemeinde: Gemeinde) {
	const r = whole(e, gemeinde);
	const n = gemeinde.stations.length;
	return {
		Komponente: {
			info: {
				hinweis: ['Alle Schnellmeldungen eingegangen!', `${n} von ${n} Ergebnissen`],
				tabelle: {
					zeilen: [
						row('Wahlberechtigte', r.eligible),
						row('Wähler/-innen', r.voters, percent(r.voters, r.eligible)),
						row('ungültige Stimmen', r.invalid),
						row('gültige Stimmen', r.valid)
					]
				}
			},
			tabelle: {
				zeilen: e.lists.map((l) => ({
					...row(l.name, r.votes.get(l.name)!, percent(r.votes.get(l.name)!, r.valid)),
					color: l.color
				}))
			},
			gewaehlte_kandidaten: { title: e.question ?? null, items: [] }
		}
	};
}

const sitze = (e: Election, gemeinden: Gemeinde[]) => ({
	Komponente: {
		sitze: {
			tabelle: {
				ueberschriften: ['Wahlvorschlag', 'Bewerber', 'Mandat'],
				zeilen: elected(e, gemeinden).map((m) => [m.list, m.name, 'Gewählt'])
			}
		}
	}
});

/** The Landkreis's CSV with the one Gemeinde that doesn't publish its result itself. */
function openDataCsv() {
	const e = ELECTIONS.find((x) => x.type === BUNDESTAG && x.date === '2025-02-23')!;
	const like = GEMEINDEN[1];
	const [first, second] = [0, 1].map((v) => stationResult(e, like, like.stations[0], v));
	const cols: [string, string | number][] = [
		['gebiet-name', `Gemeinde ${OPEN_DATA_GEMEINDE.name}`],
		['A', first.eligible!],
		['B', first.voters],
		['B1', Math.round(first.voters * 0.4)],
		['C', first.invalid],
		['D', first.votes],
		...first.lists.map((l, i): [string, number] => [`D${i + 1}`, l.votes]),
		['E', second.invalid],
		['F', second.votes],
		...second.lists.map((l, i): [string, number] => [`F${i + 1}`, l.votes])
	];
	return `${cols.map((c) => c[0]).join(';')}\r\n${cols.map((c) => c[1]).join(';')}\r\n`;
}

/** The answer for a path, or null for a 404. A string is sent as it is, anything else as JSON. */
function answer(path: string): unknown {
	if (/^\/2[1-4]\/produktion\//.test(path)) return resultPage(path);
	let m = /^\/wahltermin-20210314\/(\d{8})\/html5\/(.+)$/.exec(path);
	if (m) return html5File(m[1], m[2]);
	m = /^\/ltw26\/(.+)$/.exec(path);
	if (m) return statistikFile(m[1]);

	m = /^\/(\d{8})\/api\/termine\.json$/.exec(path);
	if (m) {
		const gemeinde = GEMEINDEN.find((x) => x.ags === m![1]);
		return gemeinde ? termine(gemeinde) : null;
	}

	m = /^\/wahltermin-(\d{4})(\d\d)(\d\d)\/(\d{8})\/daten\/(.+)$/.exec(path);
	if (!m) return null;
	const date = `${m[1]}-${m[2]}-${m[3]}`;
	const [ags, file] = [m[4], m[5]];
	const gemeinde = GEMEINDEN.find((x) => x.ags === ags);
	const today = ELECTIONS.filter((e) => e.date === date);

	if (!gemeinde) {
		// A Landkreis: who was elected to its Kreistag, and the open data.
		const members = GEMEINDEN.filter((x) => kreisOf(x.ags) === ags && !isKreisfrei(x.ags));
		if (!members.length) return null;
		const own = today.filter((e) => e.type === KREISTAG || e.type === BUNDESTAG);
		if (file === 'api/termin.json') return own.length ? termin(own, 'Landkreis') : null;
		const kreistag = own.find((e) => e.type === KREISTAG);
		if (kreistag && file === `api/wahl_${kreistag.id}/ergebnis_ebene_gesamt_${kreistag.id}_0.json`)
			return sitze(kreistag, members);
		if (date !== '2025-02-23' || ags !== '08115000') return null;
		if (file === 'opendata/open_data.json')
			return { csvs: [{ wahl: 'Bundestagswahl', ebene: 'Gemeinde', url: 'gemeinden.csv' }] };
		return file === 'opendata/gemeinden.csv' ? openDataCsv() : null;
	}

	const own = today.filter((e) => viaApi(e, gemeinde));
	if (file === 'api/termin.json') return own.length ? termin(own, gemeinde.name) : null;

	m = /^api\/wahlraum_(\d+)\.json$/.exec(file);
	if (m) {
		const station = gemeinde.stations.find((s) => s.id === Number(m![1]));
		return station && !station.postal
			? {
					strasse_hnr: 'Musterstraße 1',
					plz_ort: `12345 ${gemeinde.name}`,
					barrierefrei: 'barrierefrei'
				}
			: null;
	}

	m = /^api\/wahl_(\d+)\/(.+)\.json$/.exec(file);
	const e = m && own.find((x) => x.id === Number(m![1]));
	if (!m || !e || !e.lists.length) return null;
	if (m[2] === 'uebersicht_ebene_6_0') return uebersicht(gemeinde);
	if (
		m[2] === `ergebnis_ebene_gesamt_${e.id}_0` &&
		[BUERGERMEISTER, BUERGERENTSCHEID].includes(e.type)
	)
		return gesamtergebnis(e, gemeinde);
	if (m[2] === `ergebnis_ebene_gesamt_${e.id}_0`)
		return [GEMEINDERAT, ORTSCHAFTSRAT].includes(e.type)
			? sitze(e, [gemeinde])
			: { Komponente: {} };
	const result = /^ergebnis_ebene_6_id_(\d+)_(\d)$/.exec(m[2]);
	const station = result && gemeinde.stations.find((s) => s.id === Number(result[1]));
	return station ? ergebnis(e, gemeinde, station, Number(result![2])) : null;
}

/** Answers a test has put in place of the computed ones, by path (see `kommOneAnswers` in test.ts);
 * "/*" takes the whole server down. */
const overrides = new Map<string, unknown>();

const port = Number(process.argv[2] ?? 4010);
createServer(async (req, res) => {
	const path = req.url ?? '';
	if (req.method === 'DELETE') {
		overrides.clear();
		return res.end();
	}
	if (path === '/') return res.end('ok'); // Playwright waits for this
	if (req.method === 'PUT') {
		let sent = '';
		for await (const chunk of req) sent += chunk;
		overrides.set(path, JSON.parse(sent));
		return res.end();
	}
	if (overrides.has('/*')) return res.writeHead(503).end(); // komm.one is down
	const body = overrides.has(path) ? overrides.get(path) : answer(path);
	if (body === null) return res.writeHead(404).end();
	if (Buffer.isBuffer(body)) return res.end(body);
	res.setHeader('Content-Type', typeof body === 'string' ? 'text/plain' : 'application/json');
	res.end(typeof body === 'string' ? body : JSON.stringify(body));
}).listen(port, '127.0.0.1', () => console.log(`fake komm.one on http://127.0.0.1:${port}`));
