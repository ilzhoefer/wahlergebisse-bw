import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { csvText } from '#lib/server/csv-export/csv.ts';
import { getLocalVoteRows } from '#lib/server/localVotes.ts';
import { LOCAL_VOTE_COLUMNS } from '#lib/csv-export/files.ts';
import { LOCAL_VOTE_ARTEN, type LocalVoteArt } from '#lib/electionTypeId.ts';
import type { RequestHandler } from './$types';

/** GET /daten/export/vor-ort/buergermeister.csv or …/buergerentscheid.csv: every vote on record. */
export const GET: RequestHandler = async ({ params }) => {
	if (!Object.hasOwn(LOCAL_VOTE_ARTEN, params.art)) error(404);
	const rows = await getLocalVoteRows(db, LOCAL_VOTE_ARTEN[params.art as LocalVoteArt]);
	return new Response(csvText(rows, LOCAL_VOTE_COLUMNS), {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${params.art}.csv"`
		}
	});
};
