import { and, asc, eq } from 'drizzle-orm';
import type { db as DbType } from '#lib/server/db/index.ts';
import { elections } from '#lib/server/db/schema.ts';
import { BASE, formatDateForUrl, padAgs } from './client';
import { hasStatistikBwSource, SOURCES } from './statistikBw';

type Db = typeof DbType;

const SAMPLE = 5;

/**
 * Before a full run deletes an election: throws unless its source still has it. With komm.one down, or
 * after it has taken an old Wahltermin offline, the run would delete everything, find nothing and count
 * as done. One answer out of a few Gemeinden spread over the list is enough. An outage that only starts
 * during the run can't be ruled out this way.
 */
export async function assertSourceAnswers(
	db: Db,
	date: string,
	electionTypeId: number,
	cityList: { rs: number; ags: number }[]
) {
	let urls: string[][];
	if (hasStatistikBwSource(date, electionTypeId)) urls = [[SOURCES[date].csv]];
	else {
		const rows = await db
			.selectDistinct({ rs: elections.rs })
			.from(elections)
			.where(and(eq(elections.date, date), eq(elections.electionType, electionTypeId)))
			.orderBy(asc(elections.rs));
		if (rows.length === 0) return; // nothing to lose yet
		const agsOf = new Map(cityList.map((c) => [c.rs, padAgs(c.ags)]));
		const termin = `${BASE}/wahltermin-${formatDateForUrl(date)}`;
		const all = rows.flatMap((r) => agsOf.get(r.rs) ?? []);
		const step = Math.max(1, Math.floor(all.length / SAMPLE));
		urls = all
			.filter((_, i) => i % step === 0)
			.map((ags) => [
				`${termin}/${ags}/daten/api/termin.json`,
				`${termin}/${ags}/api/praesentation/termin.json`,
				`${termin}/${ags}/html5/index.html`,
				// Published by its Landkreis only.
				`${termin}/${ags.slice(0, 5)}000/daten/opendata/open_data.json`
			]);
	}
	for (const url of urls.flat()) if (await answers(url)) return;
	throw new Error(
		'Die Quelle liefert diese Wahl gerade nicht. Es wurde nichts gelöscht, die vorhandenen Ergebnisse bleiben.'
	);
}

async function answers(url: string): Promise<boolean> {
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
		await res.body?.cancel();
		return res.ok;
	} catch {
		return false;
	}
}
