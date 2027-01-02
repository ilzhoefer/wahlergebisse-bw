/** Whether `n` can be an election type at all. Postgres answers a number too large for its integer
 * column with an error, which would be a 500. */
export const isElectionTypeId = (n: number): boolean =>
	Number.isInteger(n) && n > 0 && n <= 0x7fffffff;

/** Bürgermeisterwahl, Ortschaftsratswahl, Bürgerentscheid, Andere: held by single Gemeinden, most of them
 * on days of their own. The admin page can crawl all days of such a type in one go. */
export const LOCAL_VOTE_TYPES: readonly number[] = [7, 8, 9, 10];

export const BUERGERMEISTERWAHL = 7;
export const ORTSCHAFTSRATSWAHL = 8;
export const BUERGERENTSCHEID = 9;
/** Their names in addresses. */
export const LOCAL_VOTE_ARTEN = {
	buergermeister: BUERGERMEISTERWAHL,
	buergerentscheid: BUERGERENTSCHEID
} as const;
export type LocalVoteArt = keyof typeof LOCAL_VOTE_ARTEN;
/** Decided between people or between Ja and Nein, not between lists. Their results are also kept whole,
 * one row per round (`local_vote`), as parties, shares of Kreise and trends say nothing about them. */
export const isLocalVote = (type: number): boolean =>
	type === BUERGERMEISTERWAHL || type === BUERGERENTSCHEID;
