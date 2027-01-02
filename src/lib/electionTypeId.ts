/** Whether `n` can be an election type at all. Postgres answers a number too large for its integer
 * column with an error, which would be a 500. */
export const isElectionTypeId = (n: number): boolean =>
	Number.isInteger(n) && n > 0 && n <= 0x7fffffff;

/** Bürgermeisterwahl, Ortschaftsratswahl, Bürgerentscheid, Andere: held by single Gemeinden, most of them
 * on days of their own. The admin page can crawl all days of such a type in one go. */
export const LOCAL_VOTE_TYPES: readonly number[] = [7, 8, 9, 10];
