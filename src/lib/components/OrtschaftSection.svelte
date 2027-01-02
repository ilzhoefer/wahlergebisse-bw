<script lang="ts">
	import { resolve } from '$app/paths';
	import { fmtNum, fmtPct } from '#lib/map/breakdown.ts';
	import type { Ortschaft } from '#lib/server/ortschaften.ts';
	import * as m from '#lib/paraglide/messages.js';

	/** Each Ortschaft's council election: one line, which opens to all lists and the elected. */
	let { ortschaften, absolute }: { ortschaften: Ortschaft[]; absolute: boolean } = $props();

	/** Lists without a vote or seat say nothing; those come from ballots printed but not used. */
	const listsOf = (o: Ortschaft) => o.lists.filter((l) => l.votes > 0 || l.members.length > 0);
</script>

{#snippet people(names: string[])}
	<ul class="people">
		{#each names as name, i (i)}
			<li><a href={resolve('/kandidat/[name]', { name })}>{name}</a></li>
		{/each}
	</ul>
{/snippet}

<h3>{m.gemeinde_ortschaften()}</h3>
<div class="ortschaften">
	{#each ortschaften as o (o.electionId)}
		<details>
			<summary>
				<span class="name">{o.name}</span>
				<span class="facts">
					{[
						o.turnout === null ? null : `${m.map_info_wahlbeteiligung()} ${fmtPct(o.turnout)}`,
						o.seats ? m.gemeinde_seats({ n: o.seats }) : null
					]
						.filter(Boolean)
						.join(' · ')}
				</span>
				<!-- The same as the numbers inside, which a screen reader gets there. -->
				<span class="split" aria-hidden="true">
					{#each listsOf(o) as l (l)}
						<span style="width: {l.share}%; background: {l.color}"></span>
					{/each}
				</span>
			</summary>
			<ul class="lists">
				{#each listsOf(o) as l (l)}
					<li>
						<span class="list">
							<span class="dot" style="background: {l.color}"></span>
							<span class="list-name">{l.name}</span>
							<span class="value">{absolute ? fmtNum(l.votes) : fmtPct(l.share)}</span>
							<span class="seats">
								{l.members.length ? m.gemeinde_seats({ n: l.members.length }) : ''}
							</span>
						</span>
						{#if l.members.length}{@render people(l.members)}{/if}
					</li>
				{/each}
				{#if o.otherMembers.length}
					<li>
						<span class="list">{m.gemeinde_ortschaft_no_list()}</span>
						{@render people(o.otherMembers)}
					</li>
				{/if}
			</ul>
		</details>
	{/each}
</div>

<style>
	h3 {
		margin: 18px 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.ortschaften {
		border-top: 1px solid var(--map-border-soft);
	}
	details {
		border-bottom: 1px solid var(--map-border-soft);
	}
	summary {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
		padding: 8px 0;
		font-size: 13px;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary::before {
		content: '▸';
		color: var(--map-ink-muted);
	}
	details[open] summary::before {
		content: '▾';
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.facts {
		margin-left: auto;
		font-size: 12px;
		color: var(--map-ink-3);
	}
	.split {
		display: flex;
		flex-basis: 100%;
		height: 6px;
		border-radius: 3px;
		overflow: hidden;
		background: var(--map-bg-surface-sunken);
	}
	.lists {
		margin: 2px 0 12px;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-size: 12.5px;
	}
	.list {
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		border-radius: 50%;
	}
	.list-name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.value {
		font: 500 11.5px var(--map-font-mono);
		color: var(--map-ink-2);
	}
	.seats {
		min-width: 54px;
		text-align: right;
		font-size: 12px;
		color: var(--map-ink-3);
	}
	.people {
		margin: 3px 0 0 17px;
		padding: 0;
		list-style: none;
		line-height: 1.5;
	}
	.people li {
		display: inline;
	}
	.people li:not(:last-child)::after {
		content: ', ';
	}
	.people a {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--map-border-strong);
		text-underline-offset: 2px;
	}
</style>
