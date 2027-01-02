import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import { getStatewideListJumps } from '#lib/server/listJumps.ts';
import * as m from '#lib/paraglide/messages.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const stats = await getStatewideListJumps(db, url.searchParams.get('datum'));
	if (!stats) error(404, m.error_no_elected_members());
	return { stats };
};
