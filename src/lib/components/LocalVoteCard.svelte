<script lang="ts">
	import { BUERGERENTSCHEID } from '#lib/electionTypeId.ts';
	import { formatDate } from '#lib/formatDate.ts';
	import { decisionOf, electedMayor, turnoutOf } from '#lib/localVote.ts';
	import { fmtNum, fmtPct } from '#lib/map/breakdown.ts';
	import type { LocalVote } from '#lib/server/localVotes.ts';
	import * as m from '#lib/paraglide/messages.js';

	/** One round of a Bürgermeisterwahl, or one Bürgerentscheid. */
	let { vote }: { vote: LocalVote } = $props();

	const TOP = 8;
	const isQuestion = $derived(vote.electionType === BUERGERENTSCHEID);
	const decision = $derived(isQuestion ? decisionOf(vote) : null);
	const winner = $derived(isQuestion ? decision?.answer : electedMayor(vote));
	const turnout = $derived(turnoutOf(vote));
	const share = (votes: number) => (votes / vote.valid) * 100;

	// Ja before Nein as on the ballot, people by votes.
	const options = $derived(
		isQuestion ? vote.options : [...vote.options].sort((a, b) => b.votes - a.votes)
	);
	const most = $derived(Math.max(1, ...options.map((o) => o.votes)));
	const shown = $derived(options.length > TOP + 1 ? options.slice(0, TOP) : options);
	const rest = $derived(options.slice(shown.length));

	const outcome = $derived.by(() => {
		if (!vote.complete) return m.local_vote_counting();
		if (!isQuestion) {
			if (winner) return m.local_vote_elected({ name: winner });
			return vote.runoff ? m.local_vote_tie() : m.local_vote_no_majority();
		}
		if (!decision) return null;
		const { answer, quorum, binding } = decision;
		if (binding === null) return m.local_vote_answer({ answer });
		return (binding ? m.local_vote_binding : m.local_vote_not_binding)({
			answer,
			quorum: fmtNum(quorum)
		});
	});
</script>

<article class="vote">
	<h3>
		{formatDate(vote.date)}{vote.runoff ? ` · ${m.local_vote_runoff()}` : ''}
		{#if turnout !== null}
			<span class="turnout">· {m.map_info_wahlbeteiligung()} {fmtPct(turnout)}</span>
		{/if}
	</h3>
	{#if isQuestion}<p class="question">{vote.question ?? vote.title}</p>{/if}
	{#if outcome}<p class={['outcome', { open: !winner || decision?.binding === false }]}>
			{outcome}
		</p>{/if}
	<ul class="options">
		{#each shown as o, i (i)}
			<li class={{ won: o.name === winner }}>
				<span class="name">{o.name}</span>
				<span class="track">
					<span
						class="fill"
						style="width: {(o.votes / most) * 100}%; background: {o.color ??
							'var(--map-ink-muted)'}"
					></span>
				</span>
				<span class="value">{fmtPct(share(o.votes))}</span>
				<span class="value votes">{fmtNum(o.votes)}</span>
			</li>
		{/each}
	</ul>
	{#if rest.length > 0}
		{const votes = $derived(rest.reduce((sum, o) => sum + o.votes, 0))}
		<p class="figures">
			{m.local_vote_rest({ n: rest.length, share: fmtPct(share(votes)), votes: fmtNum(votes) })}
		</p>
	{/if}
	<p class="figures">
		{m.local_vote_figures({
			eligible: fmtNum(vote.eligible),
			valid: fmtNum(vote.valid),
			invalid: fmtNum(vote.invalid)
		})}
		{#if vote.sourceUrl}
			<a href={vote.sourceUrl} rel="noopener external">{m.local_vote_source()}</a>
		{/if}
	</p>
</article>

<style>
	.vote + :global(.vote) {
		margin-top: 20px;
		border-top: 1px solid var(--map-border-soft);
	}
	h3 {
		margin: 16px 0 6px;
		font-size: 13px;
		font-weight: 600;
	}
	.turnout {
		font-weight: 500;
		color: var(--map-ink-3);
	}
	.question {
		margin: 0 0 6px;
		font-family: var(--map-font-heading);
		font-size: 16px;
		line-height: 1.35;
		overflow-wrap: anywhere;
	}
	.outcome {
		margin: 0 0 10px;
		font-size: 13px;
		font-weight: 600;
		color: var(--map-success-text);
	}
	.outcome.open {
		color: var(--map-ink-3);
	}
	.options {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: minmax(70px, 180px) 1fr auto auto;
		gap: 5px 10px;
		align-items: center;
		font-size: 12.5px;
	}
	.options li {
		display: contents;
	}
	.name {
		overflow-wrap: anywhere;
	}
	.won .name {
		font-weight: 600;
	}
	.track {
		height: 8px;
		background: var(--map-bg-surface-sunken);
		border-radius: 0 4px 4px 0;
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: 0 4px 4px 0;
	}
	.value {
		font: 500 11.5px var(--map-font-mono);
		text-align: right;
		color: var(--map-ink-2);
	}
	.votes {
		color: var(--map-ink-muted);
	}
	.figures {
		margin: 8px 0 0;
		font-size: 12px;
		color: var(--map-ink-3);
	}
	.figures a {
		text-decoration: underline;
		color: var(--map-accent);
	}
</style>
