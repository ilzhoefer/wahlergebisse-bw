/**
 * komm.one's result pages since 2026, in the two kinds there are: static HTML, and an app that loads its
 * content as gzipped JSON, where a widget only holds what differs from a template. Reduced to the parts
 * that say something; the structure is the real one's. For fake-komm-one.ts and tests/result-pages.test.ts.
 */
import { gzipSync } from 'node:zlib';
import { BUERGERENTSCHEID, PAGE_VOTES, pagePath, whole, type PageVote } from './data.ts';

const german = (n: number, digits = 0) =>
	n.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const escape = (s: string) =>
	s.replace(/[äöüÄÖÜ]/g, (c) => `&${'aouAOU'['äöüÄÖÜ'.indexOf(c)]}uml;`).replace(/ß/g, '&szlig;');

/** The heads and rows of its table of votes, and what is around it. */
function content(e: PageVote) {
	const gemeinde = e.gemeinden[0];
	const r = whole(e, gemeinde);
	const question = e.type === BUERGERENTSCHEID;
	const share = (n: number, of: number) => `${german((n / of) * 100, 1)} %`;
	return {
		name: gemeinde.name,
		question,
		turnout: (r.voters / r.eligible) * 100,
		quorum: Math.ceil(r.eligible * 0.2),
		heads: [question ? e.question! : 'Direktkandidat/in', 'Stimmen', 'Anteil'],
		options: e.lists.map((l) => ({
			cells: [l.name, german(r.votes.get(l.name)!), share(r.votes.get(l.name)!, r.valid)],
			color: l.color
		})),
		// A Bürgerentscheid's page doesn't say how many were entitled to vote, nor how many did.
		figures: [
			...(question
				? []
				: [
						['Wahlberechtigte', german(r.eligible), '-'],
						['Wählende', german(r.voters), share(r.voters, r.eligible)]
					]),
			['Ungültige Stimmen', german(r.invalid), share(r.invalid, r.voters)],
			['Gültige Stimmen', german(r.valid), share(r.valid, r.voters)]
		]
	};
}

export function htmlPage(e: PageVote, status = 'Amtliches Endergebnis'): string {
	const c = content(e);
	const day = new Date(e.date).toLocaleDateString('de-DE', { dateStyle: 'long', timeZone: 'UTC' });
	const row = (cells: string[], color?: string) =>
		`<tr ><th class="align-left" scope="row">${
			color
				? `<span class="partei"><span class="partei__farbe" style="color:${color}"></span><span class="partei__name">${cells[0]}</span></span>`
				: cells[0]
		}</th>${cells
			.slice(1)
			.map((x) => `<td class="tableexport-string"> ${x.replace(' %', '&nbsp;%')}</td>`)
			.join('')}</tr>`;
	return escape(`<!DOCTYPE html><html lang="de"><head><title>Ergebnisse ${e.title} in ${c.name}</title></head><body>
<h1 aria-label="${e.title}" class="wahl__name"><a href="index.html" >${e.title}</a></h1>
<p class="stand"> ${day}, ${c.name} </p><p class="stand"> ${status} </p>
${c.question ? `<div role="heading">${e.question}</div><p > Zum Erreichen des Quorums sind ${german(c.quorum)} Ja-Stimmen notwendig. </p>` : ''}
<p class="wahlbeteiligung__wrapper"><span class="js-wahlbeteiligung__number" data-from="0" data-to="${c.turnout.toFixed(1)}">${german(c.turnout, 1)}</span>&nbsp;%</p>
<table class="tablesaw"><thead><tr><th scope="col">Stichwahlteilnehmer/in</th><th scope="col">Stimmen</th><th scope="col">Anteil</th></tr></thead><tbody></tbody></table>
<table class="tablesaw table-stimmen"><caption><h3>Ergebnis&uuml;bersicht</h3></caption>
<thead><tr >${c.heads.map((h) => `<th class="align-left" scope="col" data-sort="x"> ${h}</th>`).join('')}</tr></thead>
<tbody>${c.options.map((o) => row(o.cells, o.color)).join('')}</tbody>
<tfoot>${c.figures.map((f) => row(f)).join('')}</tfoot></table></body></html>`);
}

const ORDER = 1;
/** The JSON behind an app page; the Gemeinde's own page is the one at `ORDER`. */
export function appFile(e: PageVote, status = 'Amtliches Endergebnis') {
	const c = content(e);
	const cell = (text: string | null, color?: string) =>
		color ? { content: null, politicalParty: { name: text, color } } : { content: text };
	const table = (heads: string[], body: object[], foot: object[]) => ({
		component: {
			caption: { subHeaders: [`${e.title}, ${c.name}`, status] },
			columnGroups: heads.map((header) => ({ header })),
			bodyRows: body,
			footerRows: foot
		}
	});
	const card = (widget: object) => ({ widget });
	return {
		templates: {
			widgets: {
				id_table: { type: 'STIMMEN_TABELLE', header: null },
				id_turnout: {
					type: 'WAHLBETEILIGUNG',
					components: [{ component: { title: 'Wahlbeteiligung:', valueStartCountingFrom: '0' } }]
				}
			},
			pages: [
				{ page: { type: 'SIMPLE', titleFooter: { title: `Ergebnisse ${e.title} in ${c.name}` } } }
			]
		},
		content: [
			[
				{ page: { contentWidgetRows: [] } },
				{
					page: {
						contentWidgetRows: [
							{
								cards: [
									card({
										id: 'id_turnout',
										components: [{ component: { valueEndCountingAt: String(c.turnout) } }]
									}),
									card({
										id: 'id_table',
										components: [table(['Stichwahlteilnehmer/in', 'Stimmen', 'Anteil'], [], [])]
									})
								]
							},
							{
								cards: [
									card({
										id: 'id_table',
										components: [
											table(
												c.heads,
												c.options.map((o) => ({
													cells: [cell(o.cells[0], o.color), cell(o.cells[1]), cell(o.cells[2])]
												})),
												c.figures.map((f) => ({ cells: f.map((x) => cell(x)) }))
											)
										]
									})
								]
							}
						]
					}
				}
			]
		]
	};
}

/** The answer for a path, or null for a 404. */
export function resultPage(path: string): string | Buffer | object | null {
	const e = Object.values(PAGE_VOTES).find((x) => path.startsWith(pagePath(x)));
	if (!e) return null;
	const file = path.slice(pagePath(e).length);
	if (file === 'index.html')
		return e.app ? '<!DOCTYPE html><title>Vite App</title><div id="app"></div>' : htmlPage(e);
	if (!e.app) return null;
	if (file === 'index_metadata.json') return { metaDataFilePointer: 'ergebnisse' };
	if (file === 'ergebnisse_metadata.json')
		return {
			compressionType: 'GZIP_WITH_MINIFICATION',
			indexJsonName: 'ergebnisse',
			gebieteMap: { ergebnisse: { file: 'ergebnisse_0', order: ORDER } }
		};
	return file === 'ergebnisse_0.json.gz' ? gzipSync(JSON.stringify(appFile(e))) : null;
}
