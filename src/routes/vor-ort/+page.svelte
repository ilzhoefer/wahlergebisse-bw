<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { FeatureCollection } from 'geojson';
	import LocalVoteCard from '#lib/components/LocalVoteCard.svelte';
	import MapView, { type RegionItem } from '#lib/components/MapView.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import { formatDate } from '#lib/formatDate.ts';
	import { fmtNum, fmtPct } from '#lib/map/breakdown.ts';
	import { turnoutColorScale, turnoutGradientCss } from '#lib/map/colors.ts';
	import { GEO_URL } from '#lib/map/geoUrls.ts';
	import { writeLocalVoteParams, type LocalVoteShareState } from '#lib/map/shareUrl.ts';
	import type { LatestLocalVote } from '#lib/server/localVotes.ts';
	import * as m from '#lib/paraglide/messages.js';

	let { data } = $props();
	// The address is the state: every choice is a link, so a copied one shows the same.
	const shared = $derived(data.shared);
	const href = (change: Partial<LocalVoteShareState>) =>
		`${resolve('/vor-ort')}?${writeLocalVoteParams({ ...shared, ...change })}`;

	const isQuestion = $derived(shared.art === 'buergerentscheid');
	const title = $derived(isQuestion ? m.local_vote_questions() : m.local_vote_mayors());

	let geojson = $state.raw<FeatureCollection>({ type: 'FeatureCollection', features: [] });
	onMount(() => {
		fetch(GEO_URL.gemeinde)
			.then((r) => r.json())
			.then((geo) => (geojson = geo));
	});

	// Ja and Nein differ for colour-blind people too; what decided nothing is grey.
	const JA = '#2f6f9f';
	const NEIN = '#d98324';
	const OPEN = '#a39b8c';

	const byTurnout = $derived(shared.karte === 'beteiligung');
	const valueOf = (v: LatestLocalVote) => (byTurnout ? v.turnout : v.share);
	const values = $derived(data.latest.map(valueOf).filter((v) => v !== null));
	const scale = $derived(turnoutColorScale(values));
	function colorOf(v: LatestLocalVote): string | null {
		if (isQuestion && !byTurnout)
			return v.winner === null || v.binding === false ? OPEN : v.winner === 'Ja' ? JA : NEIN;
		const value = valueOf(v);
		if (value === null) return OPEN;
		return scale(value) ?? null;
	}
	const items = $derived(
		data.latest.map((v): RegionItem => ({ key: String(v.rs), color: colorOf(v) }))
	);
	const byRs = $derived(new Map(data.latest.map((v) => [v.rs, v])));

	function outcome(v: LatestLocalVote): string {
		if (!v.complete) return m.local_vote_counting();
		if (v.winner === null)
			return !isQuestion && v.runoff ? m.local_vote_tie() : m.local_vote_no_majority();
		const result = `${v.winner} ${fmtPct(v.share)}`;
		return v.binding === false ? `${result} · ${m.local_vote_quorum_missed()}` : result;
	}

	const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
	function formatPopup(properties: Record<string, unknown>) {
		const v = byRs.get(Number(properties.rs));
		const lines = v
			? [
					`${formatDate(v.date)}${v.runoff ? ` · ${m.local_vote_runoff()}` : ''}`,
					outcome(v),
					`${m.map_info_wahlbeteiligung()} ${fmtPct(v.turnout)}`
				]
			: [m.local_vote_none_here()];
		return `<strong>${escape(String(properties.name ?? ''))}</strong><br>${lines.map(escape).join('<br>')}`;
	}
	// eslint-disable-next-line svelte/no-navigation-without-resolve -- href builds on resolve()
	const go = (to: string) => goto(to, { reset: false });

	const selected = $derived(byRs.get(shared.gebiet ?? 0));
	let all = $state(false);
	const FIRST = 30;
	const listed = $derived(all ? data.latest : data.latest.slice(0, FIRST));
</script>

<PageMeta {title} description={m.local_vote_description()} />

<div class="map-root page">
	<SiteHeader kicker={m.local_vote_kicker()} />
	<div class="body">
		<div class="map" role="region" aria-label={m.local_vote_map_label()}>
			<MapView
				{geojson}
				sourceKey={geojson.features.length > 0 ? 'gemeinde' : ''}
				keyProperty="rs"
				{items}
				{formatPopup}
				onFeatureClick={(p) => go(href({ gebiet: Number(p.rs) }))}
			/>
			<div class="legend">
				<span class="map-lbl">
					{byTurnout
						? m.map_info_wahlbeteiligung()
						: isQuestion
							? m.local_vote_legend_answer()
							: m.local_vote_legend_share()}
				</span>
				{#if isQuestion && !byTurnout}
					<span class="key"><i style="background: {JA}"></i>Ja</span>
					<span class="key"><i style="background: {NEIN}"></i>Nein</span>
					<span class="key"><i style="background: {OPEN}"></i>{m.local_vote_quorum_missed()}</span>
				{:else if values.length > 0}
					<span class="bar" style="background: {turnoutGradientCss}"></span>
					<span class="ends">
						<span>{fmtPct(Math.min(...values))}</span>
						<span>{fmtPct(Math.max(...values))}</span>
					</span>
					{#if !byTurnout}
						<span class="key"><i style="background: {OPEN}"></i>{m.local_vote_nobody()}</span>
					{/if}
				{/if}
			</div>
		</div>

		<main class="panel">
			<h1>{title}</h1>
			<p class="intro">{m.local_vote_intro()}</p>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- href builds on resolve() -->
			<nav class="switch" aria-label={m.local_vote_switch_type()}>
				<a
					href={href({ art: 'buergermeister' })}
					aria-current={isQuestion ? undefined : 'true'}
					data-sveltekit-reset="false"
				>
					{m.local_vote_mayors()}
				</a>
				<a
					href={href({ art: 'buergerentscheid' })}
					aria-current={isQuestion ? 'true' : undefined}
					data-sveltekit-reset="false"
				>
					{m.local_vote_questions()}
				</a>
			</nav>
			<nav class="switch" aria-label={m.local_vote_switch_map()}>
				<a
					href={href({ karte: 'ergebnis' })}
					aria-current={byTurnout ? undefined : 'true'}
					data-sveltekit-reset="false"
				>
					{m.local_vote_map_result()}
				</a>
				<a
					href={href({ karte: 'beteiligung' })}
					aria-current={byTurnout ? 'true' : undefined}
					data-sveltekit-reset="false"
				>
					{m.map_info_wahlbeteiligung()}
				</a>
			</nav>

			{#if shared.gebiet !== undefined}
				<section class="selected">
					<div class="selected-head">
						<h2>
							{#if selected}
								<a href={resolve('/gemeinde/[rs]', { rs: String(selected.rs) })}>{selected.city}</a>
							{:else}
								{m.local_vote_none_here()}
							{/if}
						</h2>
						<a href={href({ gebiet: undefined })} data-sveltekit-reset="false">
							{m.local_vote_close()}
						</a>
					</div>
					{#each data.selected as vote (vote.electionId)}
						<LocalVoteCard {vote} />
					{/each}
				</section>
			{/if}

			<h2>{m.local_vote_latest({ n: fmtNum(data.latest.length) })}</h2>
			<ul class="list">
				{#each listed as v (v.rs)}
					<li>
						<a
							href={href({ gebiet: v.rs })}
							aria-current={v.rs === shared.gebiet ? 'true' : undefined}
						>
							<span class="city">{v.city}</span>
							<span class="date">{formatDate(v.date)}</span>
							{#if v.question}<span class="what">{v.question}</span>{/if}
							<span class="what">{outcome(v)}</span>
						</a>
					</li>
				{:else}
					<li class="what">{m.gemeinde_no_data()}</li>
				{/each}
			</ul>
			{#if data.latest.length > FIRST && !all}
				<button type="button" class="more" onclick={() => (all = true)}>
					{m.local_vote_show_all({ n: fmtNum(data.latest.length) })}
				</button>
			{/if}
			<p class="note">
				{m.local_vote_source_note()}
				<a href="{resolve('/daten')}/export/vor-ort/{shared.art}.csv" download>
					{m.local_vote_csv()}
				</a>
			</p>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</main>
	</div>
</div>

<style>
	.page {
		min-height: 100vh;
		color: var(--map-ink);
	}
	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 420px;
	}
	.map {
		position: sticky;
		top: 61px;
		height: calc(100vh - 61px);
	}
	.panel {
		padding: 20px;
		background: var(--map-bg-surface);
		border-left: 1px solid var(--map-border-strong);
	}
	@media (max-width: 899px) {
		.body {
			grid-template-columns: minmax(0, 1fr);
		}
		.map {
			position: relative;
			top: 0;
			height: 55vh;
		}
		.panel {
			border-left: none;
			border-top: 1px solid var(--map-border-strong);
			padding: 16px;
		}
	}
	h1 {
		margin: 0 0 6px;
		font-family: var(--map-font-heading);
		font-size: 28px;
		font-weight: 500;
		line-height: 1.15;
	}
	h2 {
		margin: 20px 0 6px;
		font-family: var(--map-font-heading);
		font-size: 19px;
		font-weight: 500;
	}
	.intro,
	.note {
		margin: 0 0 12px;
		font-size: 13px;
		color: var(--map-ink-3);
	}
	.note {
		margin-top: 16px;
	}
	.panel .note a {
		text-decoration: underline;
	}
	.panel a {
		color: var(--map-accent);
	}
	.switch {
		display: flex;
		gap: 2px;
		margin-bottom: 8px;
		padding: 2px;
		border-radius: 7px;
		background: var(--map-bg-surface-sunken);
	}
	.switch a {
		flex: 1;
		padding: 6px 8px;
		border-radius: 5px;
		font-size: 12.5px;
		font-weight: 500;
		text-align: center;
		text-decoration: none;
		color: var(--map-ink-2);
	}
	.switch a[aria-current] {
		background: var(--map-ink);
		color: var(--map-on-dark);
	}
	.selected {
		margin-top: 16px;
		padding: 0 14px 14px;
		border: 1px solid var(--map-border-strong);
		border-radius: 8px;
	}
	.selected-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 10px;
		font-size: 12.5px;
	}
	.selected-head h2 {
		margin: 12px 0 0;
	}
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.list a {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 2px 10px;
		padding: 8px;
		border-bottom: 1px solid var(--map-border-faint);
		text-decoration: none;
		color: var(--map-ink);
	}
	.list a:hover,
	.list a[aria-current] {
		background: var(--map-bg-selected-tint);
	}
	.city {
		font-size: 13.5px;
		font-weight: 600;
	}
	.date {
		font: 500 11.5px var(--map-font-mono);
		color: var(--map-ink-3);
	}
	.what {
		grid-column: 1 / -1;
		font-size: 12.5px;
		color: var(--map-ink-3);
		overflow-wrap: anywhere;
	}
	.more {
		margin-top: 10px;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: 12.5px;
		color: var(--map-accent);
		cursor: pointer;
	}
	.legend {
		position: absolute;
		top: 16px;
		left: 16px;
		z-index: 3;
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 170px;
		padding: 11px 13px;
		background: rgba(255, 253, 248, 0.95);
		border: 1px solid var(--map-border-strong);
		border-radius: 8px;
		box-shadow: var(--map-shadow-overlay);
		font-size: 12px;
	}
	.key {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.key i {
		width: 11px;
		height: 11px;
		border-radius: 2px;
		border: 0.5px solid var(--map-swatch-border);
	}
	.bar {
		height: 9px;
		border-radius: 2px;
	}
	.ends {
		display: flex;
		justify-content: space-between;
		font: 500 11px var(--map-font-mono);
	}
</style>
