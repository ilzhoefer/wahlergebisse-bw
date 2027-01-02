<script lang="ts">
	/**
	 * The Gemeinde page's "Urne und Briefwahl": each party's share at the polling station and by post as
	 * two marks on one line, so that the line between them is the difference.
	 */
	import { lineColor } from '#lib/map/colors.ts';
	import { fmtDiff, fmtPct } from '#lib/map/breakdown.ts';
	import type { PostParty } from '#lib/server/gemeinde.ts';
	import * as m from '#lib/paraglide/messages.js';

	let { share, parties }: { share: number; parties: PostParty[] } = $props();

	/** The common scale of all lines, up to the next full 10 %. */
	const scaleEnd = $derived(
		Math.ceil(Math.max(1, ...parties.flatMap((p) => [p.urne, p.brief])) / 10) * 10
	);
	const at = (v: number) => (v / scaleEnd) * 100;
</script>

<h3>{m.post_heading()}</h3>
<p class="note">{m.post_note({ share: fmtPct(share) })}</p>
<table>
	<thead>
		<tr>
			<td></td>
			<td class="line-cell" aria-hidden="true">
				<span class="scale"><span>0 %</span><span>{scaleEnd} %</span></span>
			</td>
			<th scope="col"><span class="mark urne"></span>{m.wahlbezirke_urne()}</th>
			<th scope="col"><span class="mark"></span>{m.wahlbezirke_brief()}</th>
			<th scope="col">{m.post_difference()}</th>
		</tr>
	</thead>
	<tbody>
		{#each parties as p (p.name)}
			<tr style="--party: {lineColor(p.color ?? '#8c7355')}">
				<th scope="row">{p.name}</th>
				<td class="line-cell" aria-hidden="true">
					<span class="track">
						<span
							class="gap"
							style="left: {at(Math.min(p.urne, p.brief))}%; width: {at(
								Math.abs(p.brief - p.urne)
							)}%"
						></span>
						<span class="mark brief" style="left: {at(p.brief)}%"></span>
						<span class="mark urne" style="left: {at(p.urne)}%"></span>
					</span>
				</td>
				<td>{fmtPct(p.urne)}</td>
				<td>{fmtPct(p.brief)}</td>
				<td class="difference">{fmtDiff(p.brief - p.urne)}</td>
			</tr>
		{/each}
	</tbody>
</table>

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
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12.5px;
	}
	th,
	td {
		padding: 7px 0 7px 12px;
		text-align: right;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	thead th,
	thead td {
		padding-block: 0 4px;
		font-size: 11.5px;
		font-weight: 400;
		color: var(--map-ink-muted);
	}
	tbody tr {
		border-top: 1px solid var(--map-border-soft);
	}
	tbody th {
		width: 92px;
		padding-left: 0;
		text-align: left;
		white-space: normal;
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	.line-cell {
		width: 50%;
	}
	.scale {
		display: flex;
		justify-content: space-between;
	}
	.track {
		position: relative;
		display: block;
		height: 14px;
		background: linear-gradient(var(--map-border-soft), var(--map-border-soft)) center / 100% 1px
			no-repeat;
	}
	.gap {
		position: absolute;
		top: 5px;
		height: 4px;
		background: var(--party);
	}
	/* The polling station is an empty ring, the letter a full dot. */
	.mark {
		display: inline-block;
		box-sizing: border-box;
		width: 12px;
		height: 12px;
		border: 2.5px solid var(--party, var(--map-ink-3));
		border-radius: 50%;
		background: var(--party, var(--map-ink-3));
	}
	.mark.urne {
		background: var(--map-bg-surface);
	}
	thead .mark {
		width: 9px;
		height: 9px;
		margin-right: 5px;
		border-width: 2px;
	}
	.track .mark {
		position: absolute;
		top: 1px;
		margin-left: -6px;
	}
	.difference {
		font-weight: 600;
	}
	@media (max-width: 759px) {
		/* The line gets a row of its own below the numbers. */
		thead .line-cell {
			display: none;
		}
		tbody tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) repeat(3, 76px);
		}
		thead tr {
			display: grid;
			grid-template-columns: minmax(0, 1fr) repeat(3, 76px);
		}
		th,
		td {
			padding-left: 4px;
		}
		tbody th {
			width: auto;
		}
		tbody .line-cell {
			grid-area: 2 / 1 / 3 / -1;
			width: auto;
			padding: 0 6px 9px;
		}
	}
</style>
