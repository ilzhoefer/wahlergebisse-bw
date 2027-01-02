import { BASE, formatDateForUrl, padAgs, parseJson } from './client';
import { parseOpenDataCsv, type OpenDataIndex } from './kreisOpenData';

/** One Wahlbezirk's result for one vote, its votes by `party_id`. */
export interface StationVotes {
	name: string;
	voters: number;
	validBallots: number;
	votes: Map<number, number>;
}
export interface OpenDataResult extends StationVotes {
	votesEligible: number | null;
	invalidBallots: number;
}

type Csv = Record<string, string>[];

/** A Gemeinde's open-data CSV of its Wahlbezirke for the election named `electionName`, or null. */
export async function fetchStationCsv(
	ags: number,
	date: string,
	electionName: string
): Promise<Csv | null> {
	const base = `${BASE}/wahltermin-${formatDateForUrl(date)}/${padAgs(ags)}/daten/opendata`;
	try {
		const index = await fetch(`${base}/open_data.json`);
		if (!index.ok) return null;
		const csv = (await parseJson<OpenDataIndex>(index)).csvs.find(
			(c) => c.ebene === 'Wahlbezirk' && electionName.startsWith(c.wahl)
		);
		const res = csv && (await fetch(`${base}/${encodeURIComponent(csv.url)}`));
		return res?.ok ? parseOpenDataCsv((await res.text()).replace(/^\uFEFF/, '')) : null;
	} catch {
		return null; // the same as nothing published
	}
}

/**
 * The results in `csv` of the Wahlbezirke called `wanted`. Columns are numbered by ballot number, with
 * gaps where a party doesn't stand, and carry no party names, while `partyIds` count without gaps. So the
 * columns in use are paired with the parties in order, and that is only trusted if it gives exactly the
 * results of every Wahlbezirk in `known`. Otherwise null.
 */
export function readStationCsv(
	csv: Csv,
	votetypeId: number,
	partyIds: number[],
	known: StationVotes[],
	wanted: string[]
): OpenDataResult[] | null {
	// C/D: invalid and valid first votes (or the only ones), E/F: second votes.
	const [invalidCol, validCol] = votetypeId === 0 ? ['C', 'D'] : ['E', 'F'];
	if (!csv[0] || !('B' in csv[0]) || !(validCol in csv[0])) return null;

	const rowsByName = new Map<string, Csv>();
	for (const row of csv)
		for (const name of new Set([row['gebiet-name'], row['gebiet-nr']]))
			if (name) rowsByName.set(name, [...(rowsByName.get(name) ?? []), row]);
	const rowOf = (name: string) => {
		const rows = rowsByName.get(name);
		return rows?.length === 1 ? rows[0] : undefined;
	};

	const ids = partyIds.toSorted((a, b) => a - b);
	const columns = Object.keys(csv[0])
		.filter((c) => c[0] === validCol && /^\d+$/.test(c.slice(1)))
		.sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
	// Some Gemeinden leave the columns of parties that don't stand empty, others fill them with zeros.
	const layouts = [
		columns.filter((c) => csv.some((r) => r[c] !== '')),
		columns.filter((c) => csv.some((r) => Number(r[c]) > 0))
	].filter((cols) => cols.length === ids.length);

	const read = (name: string, row: Record<string, string>, cols: string[]): OpenDataResult => ({
		name,
		votesEligible: row.A ? Number(row.A) : null,
		voters: Number(row.B),
		invalidBallots: Number(row[invalidCol]),
		validBallots: Number(row[validCol]),
		votes: new Map(cols.map((c, i) => [ids[i], Number(row[c])]))
	});
	const agrees = (k: StationVotes, cols: string[]) => {
		const row = rowOf(k.name);
		if (!row) return false;
		const r = read(k.name, row, cols);
		return (
			r.voters === k.voters &&
			r.validBallots === k.validBallots &&
			ids.every((id) => r.votes.get(id) === (k.votes.get(id) ?? 0))
		);
	};
	const layout = layouts.find((cols) => known.length > 0 && known.every((k) => agrees(k, cols)));
	if (!layout) return null;

	return wanted.flatMap((name) => {
		const row = rowOf(name);
		const r = row && read(name, row, layout);
		// Not counted yet, or a row that doesn't add up.
		if (!r || !(r.voters > 0)) return [];
		const sum = [...r.votes.values()].reduce((a, b) => a + b, 0);
		return sum === r.validBallots ? [r] : [];
	});
}
