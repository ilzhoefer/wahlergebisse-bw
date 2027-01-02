import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getGemeindePage } from '#lib/server/gemeinde.ts';
import { getWahlbezirke } from '#lib/server/wahlbezirke.ts';
import { levelOfRs } from '#lib/map/shareUrl.ts';
import * as m from '#lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

/** Every Wahlbezirk of a Gemeinde's latest election of one type: the table on the Gemeinde page. */
export const GET: RequestHandler = async ({ params }) => {
	const rs = Number(params.rs);
	const gemeinde =
		Number.isSafeInteger(rs) && levelOfRs(rs) === 'Gemeinde' ? await getGemeindePage(db, rs) : null;
	const latest = gemeinde?.elections.find((e) => String(e.electionType) === params.wahl)?.latest;
	const table =
		latest?.breakdown &&
		(await getWahlbezirke(
			db,
			{ rs, electionType: Number(params.wahl), date: latest.date, voteType: latest.voteType },
			latest.breakdown.rows
		));
	if (!table) error(404, m.error_no_wahlbezirke());
	return Response.json(table);
};
