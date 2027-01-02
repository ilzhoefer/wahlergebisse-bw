/** "08.03.2026" for an ISO date, always with two-digit day and month. An ISO date is midnight UTC, which
 * is still the day before anywhere west of it. */
export const formatDate = (iso: string) =>
	new Date(iso).toLocaleDateString('de-DE', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	});
