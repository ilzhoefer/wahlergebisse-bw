import { db } from '#lib/server/db/index.ts';
import { getElectionTypes, getAllElectionDates } from '#lib/server/map/queries.ts';
import { mapShareMeta } from '#lib/server/map/shareMeta.ts';
import { readShareParams } from '#lib/map/shareUrl.ts';
import { getLocalVoteTypes } from '#lib/server/localVotes.ts';
import { BUERGERENTSCHEID, isLocalVote } from '#lib/electionTypeId.ts';
import { writeLocalVoteParams } from '#lib/map/shareUrl.ts';
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const shared = readShareParams(url.searchParams);
	// Votes on a person or a question have a map of their own.
	if (shared.wahl !== undefined && isLocalVote(shared.wahl))
		redirect(
			307,
			`${resolve('/vor-ort')}?${writeLocalVoteParams({
				art: shared.wahl === BUERGERENTSCHEID ? 'buergerentscheid' : 'buergermeister',
				karte: shared.modus === 'Wahlbeteiligung' ? 'beteiligung' : 'ergebnis',
				gebiet: shared.gebiet
			})}`
		);
	const [electionTypes, allDates, localVoteTypes] = await Promise.all([
		getElectionTypes(db),
		getAllElectionDates(db),
		getLocalVoteTypes(db)
	]);

	const datesByType = new Map<number, string[]>();
	for (const row of allDates) {
		if (row.electionType === null || row.date === null) continue;
		const list = datesByType.get(row.electionType) ?? [];
		list.push(row.date);
		datesByType.set(row.electionType, list);
	}

	const types = electionTypes.filter(
		(t): t is { electionType: number; electionDescription: string } =>
			t.electionType !== null && t.electionDescription !== null && !isLocalVote(t.electionType)
	);
	const byType = Object.fromEntries(datesByType);
	return {
		electionTypes: types,
		datesByType: byType,
		/** Offered in the same list, but they open the other map. */
		localVoteTypes,
		meta: await mapShareMeta(db, shared, types, byType)
	};
};
