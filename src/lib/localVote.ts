/**
 * What the figures of a Bürgermeisterwahl or Bürgerentscheid mean under Baden-Württemberg's law. Pure, so
 * the pages, the export and the crawl agree.
 */
export interface VoteFigures {
	options: { name: string; votes: number }[];
	valid: number;
	eligible: number | null;
	complete: boolean;
}

/** Ballot lines that stand for no one in particular: write-ins and the sum of the smallest. */
export const isPerson = (name: string): boolean =>
	!/^(freie zeile|sonstige|wähler ?benannte)/i.test(name.trim());

/** Who was elected mayor (§ 45 GemO): more than half of the valid votes, in the runoff the most. Null
 * while counting, if nobody was, or if the runoff is a tie, which the source can't say who won by lot. */
export function electedMayor(v: VoteFigures & { runoff: boolean }): string | null {
	if (!v.complete) return null;
	const [first, second] = [...v.options].sort((a, b) => b.votes - a.votes);
	if (!first || first.votes === 0 || !isPerson(first.name)) return null;
	const won = v.runoff ? first.votes > (second?.votes ?? 0) : first.votes > v.valid / 2;
	return won ? first.name : null;
}

/** § 21 (7) GemO since December 2015: the majority must be 20 % of those entitled to vote. */
const QUORUM = 0.2;

export interface Decision {
	answer: 'Ja' | 'Nein';
	/** Votes the answer needed; null if the number of those entitled to vote is unknown. */
	quorum: number | null;
	/** The quorum was reached. Otherwise the Gemeinderat decides. */
	binding: boolean | null;
}

/** What a Bürgerentscheid decided; null while counting, or if it isn't a Ja/Nein question. */
export function decisionOf(v: VoteFigures & { quorum: number | null }): Decision | null {
	const votes = (answer: string) =>
		v.options.find((o) => o.name.trim().toLowerCase() === answer.toLowerCase())?.votes;
	const [yes, no] = [votes('Ja'), votes('Nein')];
	if (!v.complete || yes === undefined || no === undefined) return null;
	const quorum = v.quorum ?? (v.eligible ? Math.ceil(v.eligible * QUORUM) : null);
	// A tie means Nein.
	const answer = yes > no ? 'Ja' : 'Nein';
	return { answer, quorum, binding: quorum === null ? null : Math.max(yes, no) >= quorum };
}

/** Which of two rounds is the later one, for sorting newest first. Some runoffs share the first round's day. */
export const newestFirst = (
	a: { date: string; runoff: boolean; electionId: number },
	b: { date: string; runoff: boolean; electionId: number }
): number =>
	b.date.localeCompare(a.date) ||
	Number(b.runoff) - Number(a.runoff) ||
	b.electionId - a.electionId;

/** Turnout in %. */
export const turnoutOf = (v: {
	eligible: number | null;
	voters: number | null;
	turnout: number | null;
}): number | null => (v.eligible && v.voters !== null ? (v.voters / v.eligible) * 100 : v.turnout);
