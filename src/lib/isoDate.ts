/** Whether `s` is a real calendar day as "YYYY-MM-DD". Postgres answers anything else, such as
 * 2025-02-31 or the year 0000, with an error, which would be a 500. */
export function isIsoDate(s: string): boolean {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith('0000')) return false;
	const day = new Date(`${s}T00:00:00Z`);
	// Date rolls 31 February over into March instead of refusing it.
	return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(s);
}
