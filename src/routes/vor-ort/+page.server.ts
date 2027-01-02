import { db } from '#lib/server/db/index.ts';
import { getGemeindeLocalVotes, getLatestLocalVotes } from '#lib/server/localVotes.ts';
import { LOCAL_VOTE_ARTEN } from '#lib/electionTypeId.ts';
import { readLocalVoteParams } from '#lib/map/shareUrl.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const shared = readLocalVoteParams(url.searchParams);
	const type = LOCAL_VOTE_ARTEN[shared.art];
	const [latest, selected] = await Promise.all([
		getLatestLocalVotes(db, type),
		shared.gebiet === undefined ? [] : getGemeindeLocalVotes(db, shared.gebiet)
	]);
	return { shared, latest, selected: selected.filter((v) => v.electionType === type) };
};
