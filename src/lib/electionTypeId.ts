/** Whether `n` can be an election type at all. Postgres answers a number too large for its integer
 * column with an error, which would be a 500. */
export const isElectionTypeId = (n: number): boolean =>
	Number.isInteger(n) && n > 0 && n <= 0x7fffffff;
