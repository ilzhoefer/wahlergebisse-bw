<script lang="ts">
	/**
	 * The Gemeinde page's "Wahlbezirke": how far each party's share varies between them, and every
	 * Wahlbezirk in a sortable table that is only fetched when opened (Stuttgart has hundreds).
	 */
	import { resolve } from '$app/paths';
	import { fmtNum, fmtPct } from '#lib/map/breakdown.ts';
	import type { Wahlbezirk, WahlbezirkSummary, WahlbezirkTable } from '#lib/server/wahlbezirke.ts';
	import * as m from '#lib/paraglide/messages.js';

	interface Props {
		rs: number;
		electionType: number;
		electionName: string;
		summary: WahlbezirkSummary;
		/** Votes instead of shares, like the rest of the page. */
		absolute: boolean;
		minBallots: number;
	}
	let { rs, electionType, electionName, summary, absolute, minBallots }: Props = $props();

	/** The common scale of all lines, up to the next full 10 %. */
	const scaleEnd = $derived(
		Math.ceil(Math.max(1, ...summary.spread.map((p) => p.shares[p.strongest])) / 10) * 10
	);

	/** From this many on, ticks are translucent, so that where most Wahlbezirke are is darkest. */
	const DENSE = 60;
	const LAYERS = 8;
	/** One path's strokes don't add up where they overlap, so neighbours go into different paths. */
	function layers(shares: number[]) {
		const n = shares.length > DENSE ? LAYERS : 1;
		const sorted = [...shares].sort((a, b) => a - b);
		return Array.from({ length: n }, (_, layer) =>
			sorted
				.filter((_, i) => i % n === layer)
				.map((v) => `M${v} 0V1`)
				.join('')
		);
	}
	/** Lets long names like "Affstätter Tal/Lämmleshalde/Kindergarten" wrap after a slash. */
	const breakable = (name: string) => name.replaceAll('/', '/\u200b');

	type Party = WahlbezirkSummary['spread'][number];
	/** The Wahlbezirk under the pointer, and the party on whose line it was found. */
	let picked = $state.raw<{ party: Party; station: number } | null>(null);
	/** How far (in px) a tick may be from the pointer. */
	const REACH = 12;

	function pick(e: PointerEvent, party: Party) {
		const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const distance = (share: number) =>
			Math.abs(box.left + (share / scaleEnd) * box.width - e.clientX);
		const distances = party.shares.map(distance);
		const nearest = Math.min(...distances);
		picked = nearest > REACH ? null : { party, station: distances.indexOf(nearest) };
	}
	/** Others with the same share, whose ticks lie exactly under the picked one. */
	const hidden = $derived(
		picked
			? picked.party.shares.filter((v) => v === picked!.party.shares[picked!.station]).length - 1
			: 0
	);

	let open = $state(false);
	let table = $state.raw<WahlbezirkTable | null>(null);
	let failed = $state(false);

	async function toggle() {
		open = !open;
		if (!open || table) return;
		failed = false;
		try {
			const res = await fetch(
				resolve('/api/wahlbezirke/[rs]/[wahl]', { rs: String(rs), wahl: String(electionType) })
			);
			if (!res.ok) throw new Error(String(res.status));
			table = await res.json();
		} catch {
			failed = true;
		}
	}

	/** A column: the name, the turnout, the votes, or a party by its index. */
	type Column = 'name' | 'turnout' | 'votes' | number;
	let sort = $state<{ by: Column; descending: boolean }>({ by: 'name', descending: false });

	const value = (s: Wahlbezirk, by: Exclude<Column, 'name'>) =>
		by === 'turnout'
			? (s.turnout ?? -1)
			: by === 'votes'
				? s.votes
				: absolute
					? s.partyVotes[by]
					: s.partyVotes[by] / s.votes;

	function sortBy(by: Column) {
		// Numbers start with the largest, names with the first.
		sort = { by, descending: sort.by === by ? !sort.descending : by !== 'name' };
	}

	const groups = $derived.by(() => {
		const { by, descending } = sort;
		// The server sends them in order of name.
		const sorted = [...(table?.stations ?? [])];
		if (by !== 'name') sorted.sort((a, b) => value(a, by) - value(b, by));
		if (descending) sorted.reverse();
		return [
			{ title: m.wahlbezirke_urne(), rows: sorted.filter((s) => !s.postal) },
			{ title: m.wahlbezirke_brief(), rows: sorted.filter((s) => s.postal) }
		].filter((g) => g.rows.length > 0);
	});

	const cell = (votes: number, s: Wahlbezirk) =>
		absolute ? fmtNum(votes) : fmtPct((votes / s.votes) * 100);
	const rest = (s: Wahlbezirk) =>
		Math.max(0, s.votes - s.partyVotes.reduce((sum, v) => sum + v, 0));
</script>

{#snippet head(by: Column, label: string, color?: string | null)}
	<th
		scope="col"
		class={{ num: by !== 'name' }}
		aria-sort={sort.by === by ? (sort.descending ? 'descending' : 'ascending') : undefined}
	>
		<button type="button" title={label} onclick={() => sortBy(by)}>
			{#if color}<span class="swatch" style="background: {color}"></span>{/if}
			<span class="label">{label}</span>
			<span class="arrow" aria-hidden="true">
				{sort.by === by ? (sort.descending ? '▾' : '▴') : ''}
			</span>
		</button>
	</th>
{/snippet}

<svelte:window
	onpointerdown={(e) => {
		if (picked && !(e.target as Element).closest?.('.line')) picked = null;
	}}
/>

<div class="wahlbezirke">
	<h3>{m.wahlbezirke_heading()}</h3>
	{#if summary.spread.length > 0}
		<p class="note">{m.wahlbezirke_spread_note({ n: minBallots })}</p>
		<div class="ends" aria-hidden="true">
			<span>{m.wahlbezirke_weakest()}</span>
			<span class="scale"><span>0 %</span><span>{scaleEnd} %</span></span>
			<span>{m.wahlbezirke_strongest()}</span>
		</div>
		<ul class="spread">
			{#each summary.spread as p (p.name)}
				<li>
					<span class="party">{p.name}</span>
					<span class="end weakest">
						<span class="sr-only">{m.wahlbezirke_weakest()}: </span>
						<span class="value">{fmtPct(p.shares[p.weakest])}</span>
						<span class="station">{breakable(summary.compared[p.weakest])}</span>
					</span>
					<!-- One tick per Wahlbezirk, all parties on the same scale. The table below has the same
					     numbers for everyone who can't point at a tick. -->
					<div
						class="line"
						aria-hidden="true"
						onpointermove={(e) => pick(e, p)}
						onpointerdown={(e) => pick(e, p)}
						onpointerleave={(e) => {
							// A finger has always left again; its tap stays until the next one.
							if (e.pointerType !== 'touch') picked = null;
						}}
					>
						<svg viewBox="0 0 {scaleEnd} 1" preserveAspectRatio="none">
							{#each layers(p.shares) as d, i (i)}
								<path
									{d}
									class={{ dense: p.shares.length > DENSE }}
									stroke={p.color ?? '#8c7355'}
									vector-effect="non-scaling-stroke"
								/>
							{/each}
						</svg>
						{#if picked}
							{const share = $derived(p.shares[picked.station])}
							{const at = $derived((share / scaleEnd) * 100)}
							<span class="marker" style="left: {at}%"></span>
							<!-- Shifted by its own position, so that it never sticks out at either end. -->
							<span
								class={['tip', { main: picked.party === p }]}
								style="left: {at}%; transform: translateX(-{at}%)"
							>
								<b>{fmtPct(share)}</b>
								{#if picked.party === p}
									{summary.compared[picked.station]}
									{#if hidden > 0}<span class="more">{m.wahlbezirke_same({ n: hidden })}</span>{/if}
								{/if}
							</span>
						{/if}
					</div>
					<span class="end strongest">
						<span class="sr-only">{m.wahlbezirke_strongest()}: </span>
						<span class="value">{fmtPct(p.shares[p.strongest])}</span>
						<span class="station">{breakable(summary.compared[p.strongest])}</span>
					</span>
				</li>
			{/each}
		</ul>
	{/if}

	<button type="button" class="toggle" aria-expanded={open} onclick={toggle}>
		{open
			? m.wahlbezirke_hide()
			: summary.postal > 0
				? m.wahlbezirke_show_postal({ n: summary.total, postal: summary.postal })
				: m.wahlbezirke_show({ n: summary.total })}
		{open ? '▴' : '▾'}
	</button>

	{#if open && failed}
		<p class="note" role="alert">{m.wahlbezirke_failed()}</p>
	{:else if open && !table}
		<p class="note" role="status">{m.wahlbezirke_loading()}</p>
	{:else if open && table}
		<p class="note table-note">{m.wahlbezirke_table_note()}</p>
		<div class="scroll">
			<table class="all" aria-label={m.wahlbezirke_table_label({ election: electionName })}>
				<thead>
					<tr>
						{@render head('name', m.wahlbezirke_col_station())}
						{@render head('turnout', m.map_info_wahlbeteiligung())}
						{@render head('votes', m.map_values_votes())}
						{#each table.parties as p, i (p.name)}
							{@render head(i, p.name, p.color ?? '#cfc8ba')}
						{/each}
						<th scope="col" class="num">{m.wahlbezirke_col_rest()}</th>
					</tr>
				</thead>
				{#each groups as g (g.title)}
					<tbody>
						<tr class="group">
							<th scope="rowgroup" colspan={table.parties.length + 4}>
								<span>{g.title} ({g.rows.length})</span>
							</th>
						</tr>
						{#each g.rows as s (s.id)}
							{const top = $derived(Math.max(...s.partyVotes))}
							<tr>
								<th scope="row">
									{s.name}
									{#if s.address && !s.postal}<span class="address">{s.address}</span>{/if}
								</th>
								<td class="num">{fmtPct(s.turnout)}</td>
								<td class="num">{fmtNum(s.votes)}</td>
								{#each s.partyVotes as v, i (i)}
									<td class={['num', { top: v === top }]}>{cell(v, s)}</td>
								{/each}
								<td class="num">{cell(rest(s), s)}</td>
							</tr>
						{/each}
					</tbody>
				{/each}
			</table>
		</div>
	{/if}
</div>

<style>
	h3 {
		margin: 18px 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.note {
		margin: -4px 0 8px;
		font-size: 12px;
		line-height: 1.45;
		color: var(--map-ink-3);
	}
	.table-note {
		margin-top: 8px;
	}
	.scroll {
		max-height: 70vh;
		overflow: auto;
		border: 1px solid var(--map-border-soft);
		border-radius: 6px;
	}
	table {
		border-collapse: separate;
		border-spacing: 0;
		font-size: 12.5px;
	}
	th {
		text-align: left;
		font-weight: 500;
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	/* Weakest | the line | strongest: read from left to right like the scale itself. */
	.spread,
	.ends {
		--columns: 92px minmax(0, 1fr) minmax(0, 1.9fr) minmax(0, 1fr);
		margin: 0;
		padding: 0;
		font-size: 12.5px;
	}
	.ends,
	.spread li {
		display: grid;
		grid-template-columns: var(--columns);
		align-items: center;
		column-gap: 12px;
	}
	.ends {
		margin-bottom: 2px;
		font-size: 11.5px;
		color: var(--map-ink-muted);
	}
	.ends > :first-child {
		grid-column: 2;
		text-align: right;
	}
	.scale {
		display: flex;
		justify-content: space-between;
		font-variant-numeric: tabular-nums;
	}
	.spread {
		list-style: none;
	}
	.spread li {
		padding: 7px 0;
		border-top: 1px solid var(--map-border-faint);
	}
	.party {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.line {
		position: relative;
		touch-action: pan-y;
	}
	.marker {
		position: absolute;
		top: -3px;
		bottom: -3px;
		width: 2px;
		margin-left: -1px;
		background: var(--map-ink);
		outline: 1px solid var(--map-bg-surface);
		pointer-events: none;
	}
	.tip {
		position: absolute;
		bottom: calc(100% + 4px);
		z-index: 4;
		padding: 0 4px;
		border-radius: 3px;
		background: var(--map-bg-surface);
		font-size: 11.5px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		pointer-events: none;
	}
	.tip.main {
		z-index: 5;
		padding: 3px 9px;
		border-radius: 5px;
		background: var(--map-ink);
		color: var(--map-on-dark);
		font-size: 12.5px;
		line-height: 1.35;
	}
	.more {
		display: block;
		font-size: 11.5px;
	}
	.spread svg {
		display: block;
		width: 100%;
		height: 26px;
		overflow: visible;
		border-radius: 2px;
		background: var(--map-bg-surface-sunken);
	}
	.spread path {
		fill: none;
		stroke-width: 1.5px;
	}
	.spread .dense {
		stroke-opacity: 0.3;
	}
	.end {
		line-height: 1.3;
	}
	.weakest {
		text-align: right;
	}
	.value {
		display: block;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.station {
		display: block;
		font-size: 11.5px;
		color: var(--map-ink-3);
		overflow-wrap: anywhere;
	}
	.swatch {
		display: inline-block;
		flex: none;
		width: 9px;
		height: 9px;
		margin-right: 4px;
		border-radius: 2px;
		border: 0.5px solid var(--map-swatch-border);
	}
	.toggle {
		margin: 8px 0 0;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: 12px;
		color: var(--map-accent);
		cursor: pointer;
		text-align: left;
	}
	.toggle:hover,
	.toggle:focus-visible {
		text-decoration: underline;
	}

	/* The full table: names and headings stay in view while it scrolls. */
	.all td,
	.all tbody th {
		padding: 5px 10px;
		border-top: 1px solid var(--map-border-faint);
		vertical-align: baseline;
	}
	.all thead th {
		position: sticky;
		top: 0;
		z-index: 2;
		padding: 7px 10px;
		font-size: 11.5px;
		font-weight: 600;
		color: var(--map-ink-muted);
		white-space: nowrap;
		background: var(--map-bg-surface);
		border-bottom: 1px solid var(--map-border-strong);
	}
	.all tr > th:first-child {
		position: sticky;
		left: 0;
		z-index: 1;
		min-width: 200px;
		max-width: 240px;
		background: var(--map-bg-surface);
	}
	.all thead tr > th:first-child {
		z-index: 3;
	}
	.all .group > th:first-child {
		max-width: none;
		background: var(--map-bg-surface-sunken);
		font-weight: 600;
	}
	.group span {
		position: sticky;
		left: 10px;
	}
	.all thead button {
		display: inline-flex;
		align-items: center;
		max-width: 130px;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		color: inherit;
		cursor: pointer;
	}
	.all thead button:hover {
		color: var(--map-ink);
	}
	.label {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.arrow {
		flex: none;
		width: 11px;
		text-align: right;
	}
	.address {
		display: block;
		font-size: 11px;
		font-weight: 400;
		color: var(--map-ink-muted);
	}
	.top {
		font-weight: 700;
	}
	@media (max-width: 759px) {
		.ends {
			display: block;
		}
		.ends > :not(.scale) {
			display: none;
		}
		.spread li {
			grid-template:
				'party party' auto
				'line line' auto
				'weakest strongest' auto / 1fr 1fr;
			gap: 4px 16px;
			align-items: start;
		}
		.party {
			grid-area: party;
		}
		.line {
			grid-area: line;
		}
		.tip.main {
			max-width: 100%;
			width: max-content;
			white-space: normal;
		}
		.spread .weakest {
			grid-area: weakest;
			text-align: left;
		}
		.spread .strongest {
			grid-area: strongest;
			text-align: right;
		}
		.all tr:not(.group) > th:first-child {
			min-width: 120px;
			max-width: 130px;
			overflow-wrap: anywhere;
		}
	}
</style>
