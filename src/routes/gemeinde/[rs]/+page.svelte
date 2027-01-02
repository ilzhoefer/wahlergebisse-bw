<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteSet } from 'svelte/reactivity';
	import SiteHeader from '#lib/components/SiteHeader.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import TrendChart from '#lib/components/TrendChart.svelte';
	import PostSection from '#lib/components/PostSection.svelte';
	import WahlbezirkSection from '#lib/components/WahlbezirkSection.svelte';
	import LocalVoteCard from '#lib/components/LocalVoteCard.svelte';
	import OrtschaftSection from '#lib/components/OrtschaftSection.svelte';
	import GemeindeTrend from '#lib/components/GemeindeTrend.svelte';
	import SeatChart from '#lib/components/map/SeatChart.svelte';
	import { fmtNum, fmtPct, missingStationsNote } from '#lib/map/breakdown.ts';
	import { KREISFREIE_STADT_RS } from '#lib/map/rs.ts';
	import { writeLocalVoteParams, writeShareParams } from '#lib/map/shareUrl.ts';
	import { BUERGERENTSCHEID } from '#lib/electionTypeId.ts';
	import type { ElectionHistory } from '#lib/server/gemeinde.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { formatDate as fmtDate } from '#lib/formatDate.ts';

	let { data } = $props();
	const g = $derived(data.gemeinde);

	const hasOverall = $derived(g.overall.elections.length > 1 && g.overall.series.length > 0);

	const kreisLabel = $derived(KREISFREIE_STADT_RS.has(g.rs) ? m.gemeinde_stadtkreis() : g.kreis);

	function mapHref(e: ElectionHistory) {
		return `${resolve('/')}?${writeShareParams({
			wahl: e.electionType,
			datum: e.latest.date,
			stimme: e.latest.voteType === '1' ? '1' : undefined,
			gebiet: g.rs
		})}`;
	}

	const localVoteHref = (type: number) =>
		`${resolve('/vor-ort')}?${writeLocalVoteParams({
			art: type === BUERGERENTSCHEID ? 'buergerentscheid' : 'buergermeister',
			karte: 'ergebnis',
			gebiet: g.rs
		})}`;
	/** Every section of the page, in its order. */
	const sections = $derived([...g.elections, ...g.localVotes]);

	const TOP_ROWS = 10;
	/** Regional-, Kreistags-, Gemeinderatswahl: the ballot has local voter groups' lists, not only
	 * parties (same set as LOCAL_ELECTION_TYPES in scraper/partyFamily.ts). */
	const LIST_ELECTIONS = new Set([4, 5, 6]);

	/** Shares or vote counts, for every election on the page at once (like the map panel's switch). */
	let absolute = $state(false);
	/** Elections whose full list is open instead of the top rows. */
	const expanded = new SvelteSet<number>();
	const fmtValue = (r: { votePercent: number | null; voteCount: number | null }) =>
		absolute ? fmtNum(r.voteCount) : fmtPct(r.votePercent);

	/** The latest result's top rows, scaled to the largest share like the map panel's bars; the rest
	 * (a Europawahl has 30+ lists) is summed into one line that opens the full list. Rows with seats
	 * are always shown. */
	function bars(e: ElectionHistory) {
		const rows = e.latest.breakdown?.rows.filter((r) => r.votePercent != null) ?? [];
		const max = Math.max(0.0001, ...rows.map((r) => r.votePercent!));
		const top = rows.filter((r, i) => i < TOP_ROWS || r.seats);
		const rest = rows.filter((r) => !top.includes(r));
		const restVotes = rest.some((r) => r.voteCount == null)
			? null
			: rest.reduce((sum, r) => sum + r.voteCount!, 0);
		return {
			rows: (expanded.has(e.electionType) ? rows : top).map((r) => ({
				...r,
				width: (r.votePercent! / max) * 100
			})),
			total: rows.length,
			restCount: rest.length,
			restValue: fmtValue({
				votePercent: rest.reduce((sum, r) => sum + r.votePercent!, 0),
				voteCount: restVotes
			})
		};
	}

	/** Council members grouped by the list they were elected on, biggest group first. */
	const councilGroups = $derived.by(() => {
		const byList: Record<string, { votes: number; people: string[] }> = {};
		for (const p of g.council?.members ?? []) {
			const group = (byList[p.list ?? '–'] ??= { votes: p.listVotes ?? 0, people: [] });
			group.people.push(p.name);
		}
		// Most seats first; a tie goes to the list with more votes.
		return Object.entries(byList)
			.sort((a, b) => b[1].people.length - a[1].people.length || b[1].votes - a[1].votes)
			.map(([list, { people }]) => [list, people] as const);
	});

	const description = $derived(
		m.gemeinde_meta_description({
			name: g.name,
			elections: sections.map((e) => e.description).join(', ')
		})
	);
</script>

<PageMeta title="{g.name} – {m.gemeinde_meta_title()}" {description} />

<div class="map-root page">
	<SiteHeader kicker={m.gemeinde_kicker()} />

	<main class="layout">
		<section class="card head">
			<span class="map-lbl">{m.gemeinde_kicker()} · {g.rs}</span>
			<h1>{g.name}</h1>
			<p class="sub">
				{[g.officialName !== g.name ? g.officialName : null, kreisLabel, g.regierungsbezirk]
					.filter(Boolean)
					.join(' · ')}
			</p>
			{#if g.population}
				<p class="sub">{m.gemeinde_population({ n: fmtNum(g.population) })}</p>
			{/if}
			{#if sections.length > 1}
				<nav class="jump" aria-label={m.gemeinde_jump()}>
					{#if hasOverall}<a href="#entwicklung">{m.gemeinde_overall_title()}</a>{/if}
					{#each sections as e (e.electionType)}
						<a href="#wahl-{e.electionType}">{e.description}</a>
					{/each}
				</nav>
			{/if}
		</section>

		{#if sections.length === 0}
			<p class="card">{m.gemeinde_no_data()}</p>
		{/if}

		{#if hasOverall}
			<section class="card" id="entwicklung">
				<h2>{m.gemeinde_overall_title()}</h2>
				<p class="sub intro">{m.gemeinde_overall_note({ name: g.name })}</p>
				{#key g.rs}
					<GemeindeTrend
						trend={g.overall}
						name={g.name}
						typeOrder={g.elections.map((e) => e.electionType)}
					/>
				{/key}
			</section>
		{/if}

		{#each g.elections as e (e.electionType)}
			{const b = $derived(bars(e))}
			<section class="card" id="wahl-{e.electionType}">
				<div class="section-head">
					<h2>{e.description}</h2>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- mapHref is resolve('/') plus the share query -->
					<a class="map-link" href={mapHref(e)}>{m.gemeinde_on_map()}</a>
				</div>

				<h3>
					{m.gemeinde_latest({ date: fmtDate(e.latest.date) })}
					{#if e.latest.breakdown?.turnout != null}
						<span class="turnout">
							· {m.map_info_wahlbeteiligung()}
							{fmtPct(e.latest.breakdown.turnout)}
						</span>
					{/if}
				</h3>
				{const missing = $derived(missingStationsNote(e.latest.breakdown))}
				{#if missing}
					<p class="note warn">{missing}</p>
				{/if}
				{#if e.latest.breakdown?.postalElsewhere}
					<p class="note warn">{m.map_panel_postal_elsewhere_note()}</p>
				{/if}
				{#if e.latest.voteType === '1'}
					<p class="note">{m.gemeinde_list_vote_note()}</p>
				{/if}

				{#if e.latest.breakdown?.seatTotal}
					<div class="seats">
						<SeatChart
							parties={e.latest.breakdown.rows.map((r) => ({
								name: r.partyName,
								color: r.color,
								seats: r.seats ?? 0
							}))}
						/>
					</div>
				{/if}

				{#if b.rows.length > 0}
					<div class="bars-head">
						<span class="value-switch" role="group" aria-label={m.map_values_switch_label()}>
							<button
								type="button"
								class={{ active: !absolute }}
								aria-pressed={!absolute}
								onclick={() => (absolute = false)}
							>
								{m.map_rows_heading_right_anteil()}
							</button>
							<button
								type="button"
								class={{ active: absolute }}
								aria-pressed={absolute}
								onclick={() => (absolute = true)}
							>
								{m.map_values_votes()}
							</button>
						</span>
					</div>
				{/if}
				{#if e.ortschaften.length > 1 && b.rows.length > 0}
					<p class="note">{m.gemeinde_ortschaften_sum({ n: e.ortschaften.length })}</p>
				{/if}
				<ul class="bars">
					{#each b.rows as r (r.partyName)}
						<li>
							<span class="bar-name">{r.partyName}</span>
							<span class="bar-track">
								<span class="bar-fill" style="background: {r.color}; width: {r.width}%"></span>
							</span>
							<span class="bar-val">{fmtValue(r)}</span>
							<span class="bar-seats">{r.seats ? m.gemeinde_seats({ n: r.seats }) : ''}</span>
						</li>
					{/each}
				</ul>
				{#if b.restCount > 0}
					{const open = $derived(expanded.has(e.electionType))}
					<button
						type="button"
						class="rest"
						aria-expanded={open}
						onclick={() => (open ? expanded.delete(e.electionType) : expanded.add(e.electionType))}
					>
						{open
							? m.gemeinde_rest_less()
							: (LIST_ELECTIONS.has(e.electionType)
									? m.gemeinde_rest_lists
									: m.gemeinde_rest_parties)({
									total: b.total,
									n: b.restCount,
									value: b.restValue
								})}
						{open ? '▴' : '▾'}
					</button>
				{/if}

				{#if e.ortschaften.length > 0}
					{#key `${g.rs}|${e.latest.date}`}
						<OrtschaftSection ortschaften={e.ortschaften} {absolute} />
					{/key}
				{/if}
				{#if e.latest.post}
					<PostSection {...e.latest.post} />
				{/if}
				{#if e.latest.wahlbezirke}
					<!-- Another Gemeinde or a newer result must not keep the table that is open. -->
					{#key `${g.rs}|${e.latest.date}`}
						<WahlbezirkSection
							rs={g.rs}
							electionType={e.electionType}
							electionName={e.description}
							summary={e.latest.wahlbezirke}
							minBallots={data.spreadMinBallots}
							{absolute}
						/>
					{/key}
				{/if}

				{#if e.dates.length > 1 && e.series.length > 0}
					<h3>
						{m.gemeinde_trend({ from: e.dates[0].slice(0, 4), to: e.latest.date.slice(0, 4) })}
					</h3>
					<TrendChart
						dates={e.dates}
						series={e.series.map((s) => ({ ...s, key: s.partyFamilyId }))}
						label={m.gemeinde_trend_label({ election: e.description, name: g.name })}
					/>
					{#if e.turnout.some((t) => t != null)}
						<p class="turnout-row">
							{m.map_info_wahlbeteiligung()}:
							{e.dates.map((d, i) => `${d.slice(0, 4)} ${fmtPct(e.turnout[i])}`).join(' · ')}
						</p>
					{/if}
				{/if}

				{#if e.electionType === 6 && g.council}
					<h3>
						{m.gemeinde_council({ date: fmtDate(g.council.date), n: g.council.members.length })}
					</h3>
					<div class="council">
						{#each councilGroups as [list, people] (list)}
							<div class="council-group">
								<span class="council-list">{list} ({people.length})</span>
								<ul class="council-people">
									{#each people as name (name)}
										<li><a href={resolve('/kandidat/[name]', { name })}>{name}</a></li>
									{/each}
								</ul>
							</div>
						{/each}
					</div>
				{/if}

				{#if e.electionType === 6 && data.listJumps}
					{const lj = $derived(data.listJumps)}
					<h3>{m.listjump_heading({ date: fmtDate(lj.date) })}</h3>
					<p class="note">
						{m.listjump_gemeinde_intro({ jumped: lj.jumped.length, seats: lj.seats })}
						<a href={resolve('listenspringer')}>{m.listjump_statewide_link()}</a>
					</p>
					{#if lj.teilortswahl}
						<p class="note warn">{m.listjump_teilort_note()}</p>
					{/if}
					{#if lj.alphabeticalLists.length}
						<p class="note">
							{m.listjump_alphabetical_note({ lists: lj.alphabeticalLists.join(', ') })}
						</p>
					{/if}
					<div class="jumps">
						{#each [{ title: m.listjump_jumped(), rows: lj.jumped }, { title: m.listjump_pushed_out(), rows: lj.pushedOut }] as group (group.title)}
							{#if group.rows.length}
								<div>
									<span class="council-list">{group.title} ({group.rows.length})</span>
									<ul class="jump-list">
										{#each group.rows as j (j.name + j.listName)}
											<li>
												<a href={resolve('/kandidat/[name]', { name: j.name })}>{j.name}</a>
												<span class="jump-detail">
													{j.listName} · {m.listjump_place_rank({
														position: j.position,
														rank: j.voteRank
													})}
												</span>
											</li>
										{/each}
									</ul>
								</div>
							{/if}
						{/each}
					</div>
				{/if}
			</section>
		{/each}

		{#each g.localVotes as group (group.electionType)}
			<section class="card" id="wahl-{group.electionType}">
				<div class="section-head">
					<h2>{group.description}</h2>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- localVoteHref builds on resolve() -->
					<a class="map-link" href={localVoteHref(group.electionType)}>{m.gemeinde_on_map()}</a>
				</div>
				{#each group.votes as vote (vote.electionId)}
					<LocalVoteCard {vote} />
				{/each}
			</section>
		{/each}
	</main>
</div>

<style>
	.page {
		min-height: 100vh;
		color: var(--map-ink);
	}
	.layout {
		max-width: 820px;
		margin: 0 auto;
		padding: 24px 16px 48px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.card {
		margin: 0;
		background: var(--map-bg-surface);
		border: 1px solid var(--map-border-strong);
		border-radius: 8px;
		box-shadow: var(--map-shadow-card);
		padding: 20px 24px;
		scroll-margin-top: 76px;
	}
	@media (max-width: 759px) {
		.card {
			padding: 16px;
		}
	}
	.head .map-lbl {
		color: var(--map-ink-muted);
	}
	h1 {
		margin: 4px 0 6px;
		font-family: var(--map-font-heading);
		font-size: 34px;
		font-weight: 500;
		line-height: 1.1;
	}
	h2 {
		margin: 0;
		font-family: var(--map-font-heading);
		font-size: 22px;
		font-weight: 500;
	}
	h3 {
		margin: 18px 0 8px;
		font-size: 13px;
		font-weight: 600;
	}
	.sub {
		margin: 2px 0 0;
		font-size: 13px;
		color: var(--map-ink-3);
	}
	.intro {
		margin: 4px 0 14px;
	}
	.jump {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 14px;
	}
	.jump a,
	.map-link {
		font-size: 12px;
		font-weight: 500;
		padding: 4px 9px;
		border-radius: 6px;
		border: 1px solid var(--map-border-strong);
		color: var(--map-ink-2);
		text-decoration: none;
	}
	.jump a:hover,
	.map-link:hover {
		color: var(--map-ink);
		border-color: var(--map-ink-muted);
	}
	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
	}
	.turnout {
		font-weight: 500;
		color: var(--map-ink-3);
	}
	.note,
	.turnout-row {
		margin: -4px 0 8px;
		font-size: 12px;
		color: var(--map-ink-3);
	}
	.turnout-row {
		margin: 8px 0 0;
	}
	.seats {
		max-width: 260px;
		margin-bottom: 8px;
	}
	.bars {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		grid-template-columns: minmax(90px, 200px) 1fr auto auto;
		gap: 5px 10px;
		align-items: center;
		font-size: 12.5px;
	}
	.bars li {
		display: contents;
	}
	.bar-name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.bar-track {
		height: 8px;
		background: var(--map-bg-surface-sunken);
		border-radius: 0 4px 4px 0;
	}
	.bar-fill {
		display: block;
		height: 100%;
		border-radius: 0 4px 4px 0;
	}
	.bar-val,
	.bar-seats {
		font: 500 11.5px var(--map-font-mono);
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--map-ink-2);
	}
	.bar-seats {
		color: var(--map-ink-muted);
	}
	.rest {
		margin: 6px 0 0;
		padding: 0;
		border: none;
		background: none;
		font: inherit;
		font-size: 12px;
		color: var(--map-accent);
		cursor: pointer;
		text-align: left;
	}
	.rest:hover,
	.rest:focus-visible {
		text-decoration: underline;
	}
	.bars-head {
		display: flex;
		justify-content: flex-end;
		margin: -4px 0 6px;
	}
	/* Same switch as the map panel's (ResultPanel.svelte). */
	.value-switch {
		display: flex;
		padding: 2px;
		border-radius: 6px;
		background: var(--map-bg-surface-sunken);
		font-size: 11.5px;
	}
	.value-switch button {
		border: none;
		background: none;
		padding: 3px 8px;
		border-radius: 4px;
		font: inherit;
		cursor: pointer;
		color: var(--map-ink-muted);
	}
	.value-switch button.active {
		background: var(--map-bg-surface);
		color: var(--map-ink);
		box-shadow: 0 0 0 1px var(--map-border-soft);
	}
	.note.warn {
		color: var(--map-warning-text);
	}
	.note a {
		color: var(--map-accent);
		text-decoration: underline;
	}
	.jumps {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px 24px;
		font-size: 12.5px;
	}
	.jump-list {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.jump-list a {
		color: var(--map-ink);
	}
	.jump-detail {
		margin-left: 6px;
		font-size: 11.5px;
		color: var(--map-ink-muted);
	}
	.council {
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-size: 12.5px;
		line-height: 1.5;
	}
	.council-list {
		display: block;
		font-weight: 600;
	}
	.council-people {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* Names read "Nachname, Vorname" — so a middle dot, not a comma, separates them. */
	.council-people li:not(:last-child)::after {
		content: '·';
		margin: 0 7px;
		color: var(--map-ink-muted);
	}
	.council-people a {
		color: var(--map-ink-2);
	}
</style>
