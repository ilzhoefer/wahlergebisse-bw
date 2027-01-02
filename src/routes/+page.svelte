<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type { Feature, FeatureCollection } from 'geojson';
	import MapView, { type RegionItem } from '#lib/components/MapView.svelte';
	import Toolbar, {
		type Tab,
		type ModeItem,
		type SelectOption
	} from '#lib/components/map/Toolbar.svelte';
	import ResultPanel, {
		type PanelRow,
		type PeopleGroup
	} from '#lib/components/map/ResultPanel.svelte';
	import SearchBox, { type SearchHit } from '#lib/components/map/SearchBox.svelte';
	import { searchPlaces, type Place } from '#lib/map/search.ts';
	import { makeDots, niceDotValue, type DotArea } from '#lib/map/dots.ts';
	import {
		sumBreakdowns,
		sumRows,
		partyRow,
		counterparts,
		missingStationsNote,
		isSameParty,
		votersOf,
		votesCastOf,
		fmtVoteDiff,
		rankedRow,
		fmtDiff,
		fmtPct,
		fmtNum,
		barWidth,
		toRows,
		toSingleRow
	} from '#lib/map/breakdown.ts';
	import { VISUAL_MODES, visualModeLabel, visualModeHint } from '#lib/map/visualModes.ts';
	import type { CandidateHit } from '#lib/generated-client/client.ts';
	import HoverCard from '#lib/components/map/HoverCard.svelte';
	import Legend from '#lib/components/map/Legend.svelte';
	import BreadcrumbPill from '#lib/components/map/BreadcrumbPill.svelte';
	import ModeBadge from '#lib/components/map/ModeBadge.svelte';
	import StatusLine from '#lib/components/map/StatusLine.svelte';
	import PageMeta from '#lib/components/PageMeta.svelte';
	import '#lib/components/map/theme.css';
	import {
		GEO_URL,
		wahlbezirkeUrl,
		wahlbezirkGemeinden,
		wahlbezirkPostalEstimated
	} from '#lib/map/geoUrls.ts';
	import {
		lastMapView,
		readShareParams,
		writeLocalVoteParams,
		writeShareParams,
		levelOfRs,
		type ShareState,
		type ShareEbene,
		type VisualMode
	} from '#lib/map/shareUrl.ts';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { BUERGERENTSCHEID, isLocalVote } from '#lib/electionTypeId.ts';
	import { goto } from '$app/navigation';
	import { browser } from '$app/env';
	import { rsPrefix, STUTTGART_RS, KREISFREIE_STADT_RS, NO_ELECTION_RS } from '#lib/map/rs.ts';
	import {
		LAND_ROOT,
		hasChildren,
		childLevel,
		type MapLevel,
		type PathEntry
	} from '#lib/map/path.ts';
	import {
		turnoutColorScale,
		partyColorScale,
		diffColorScale,
		paleColor
	} from '#lib/map/colors.ts';
	import type { MapMode, MapInformationMode, RegionBreakdown } from '#lib/server/map/queries.ts';
	import { client } from '#lib/generated-client/client.ts';
	import type { LiveStatus } from './api/live/+server';
	import { formatBerlin } from '#lib/berlinTime.ts';
	import * as m from '#lib/paraglide/messages.js';
	import { formatDate } from '#lib/formatDate.ts';

	let { data } = $props();

	// ---- Election / date / vote-type selectors -----------------------------------------------

	/** State from a shared link (see $lib/map/shareUrl) — applied once on load; the focused region is
	 * restored asynchronously in `restoreSharedFocus` since it needs region names from the geo files.
	 * Read from `location` in the browser: the URL sync below uses shallow routing, so after the back
	 * button returns here from another page SvelteKit loads the page's *original* URL (`page.url`)
	 * while the address bar shows the view the user left. */
	const shared = readShareParams(
		browser ? new URLSearchParams(location.search) : page.url.searchParams
	);
	/** Map only (iframe on another site): no toolbar, no panel, a link back to the full view. */
	const embed = shared.embed === true;

	// Start on the shared link's election, else the most recent one: the type with the newest date
	// (ties — several types voted the same day — keep `electionTypes` order). The date effect below
	// then keeps the shared date if valid, else picks that type's newest date. Seeded once from the
	// page data (untrack): afterwards the selection is the user's.
	let selectedElectionType = $state<number>(
		untrack(() => {
			const byType = data.datesByType as Record<number, string[]>;
			const newest = (t: number) => (byType[t] ?? []).reduce((a, b) => (b > a ? b : a), '');
			return (
				data.electionTypes.find((t) => t.electionType === shared.wahl)?.electionType ??
				data.electionTypes.reduce<number | undefined>(
					(best, t) =>
						best === undefined || newest(t.electionType) > newest(best) ? t.electionType : best,
					undefined
				) ??
				0
			);
		})
	);

	// Most recent first — matches the click-dummy's own ELECTIONS[].dates convention and its
	// onElection handler, which resets to `dates[0]` expecting that to be the newest.
	const datesForType = $derived(
		[
			...(((data.datesByType as Record<number, string[]>)[selectedElectionType] ?? []) as string[])
		].sort((a, b) => b.localeCompare(a))
	);

	let selectedDate = $state<string>(shared.datum ?? '');
	$effect(() => {
		if (!datesForType.includes(selectedDate)) selectedDate = datesForType[0] ?? '';
	});

	const isBundestagOrLandtag = $derived(selectedElectionType === 2 || selectedElectionType === 3);
	/** Elections with both an Erst- and a Zweitstimme — Bundestag always, Landtag only since the 2026
	 * two-vote reform (2021 had a single vote). Gates the Stimmensplitting mode. */
	const twoVotesOn = (date: string) =>
		selectedElectionType === 2 || (selectedElectionType === 3 && date >= '2026');
	const hasTwoVotes = $derived(twoVotesOn(selectedDate));

	let selectedVoteType = $state<'0' | '1'>(shared.stimme ?? '0');
	// Single-vote Landtagswahl (2021 and earlier): its one vote is stored as votetype 0.
	$effect(() => {
		if (!hasTwoVotes) selectedVoteType = '0';
	});
	let selectedVisualMode = $state<VisualMode>(shared.modus ?? 'Stärkste Partei');
	const splitting = $derived(selectedVisualMode === 'Stimmensplitting');
	const changing = $derived(selectedVisualMode === 'Veränderung');
	const byPost = $derived(selectedVisualMode === 'Briefwahl');
	const dotMode = $derived(selectedVisualMode === 'Punkte');
	/** Modes that colour by one selected party (and so show the party select). */
	const usesParty = $derived(selectedVisualMode === 'Hochburg' || splitting || changing || byPost);
	$effect(() => {
		if (!selectedDate) return;
		if ((splitting && !hasTwoVotes) || (changing && compareDates.length === 0))
			selectedVisualMode = 'Stärkste Partei';
	});

	/** Veränderung: an earlier date of the same election type — the baseline is always the older
	 * election, so every comparison reads "then → now". */
	let selectedCompareDate = $state<string>(shared.vergleich ?? '');
	/** Left panel: vote counts instead of shares ("Stimmen" / "Anteil" switch, or click a value). */
	let absoluteValues = $state(shared.werte === 'absolut');
	const compareDates = $derived(datesForType.filter((d) => d < selectedDate));
	/** Zweitstimmen compare with the one vote of an election that had no second. */
	const compareVoteType = $derived(twoVotesOn(selectedCompareDate) ? selectedVoteType : '0');
	$effect(() => {
		if (!compareDates.includes(selectedCompareDate)) selectedCompareDate = compareDates[0] ?? '';
	});

	const currentElectionDescription = $derived(
		data.electionTypes.find((t) => t.electionType === selectedElectionType)?.electionDescription ??
			''
	);
	const formattedSelectedDate = $derived(selectedDate ? formatDate(selectedDate) : '');
	const electionLabelText = $derived(`${currentElectionDescription} ${formattedSelectedDate}`);

	function onElectionChange(value: string) {
		if (isLocalVote(Number(value))) {
			const art = Number(value) === BUERGERENTSCHEID ? 'buergerentscheid' : 'buergermeister';
			void goto(`${resolve('/vor-ort')}?${writeLocalVoteParams({ art, karte: 'ergebnis' })}`);
			return;
		}
		selectedElectionType = Number(value);
		selectedVoteType = '0';
		// Only Bundestags-/Landtagswahl have Wahlkreise — fall back to Regierungsbezirk instead of
		// leaving an empty map.
		if (wahlkreisActive && !isBundestagOrLandtag) onEbeneChange('Regierungsbezirk');
		selectedWahlkreis = null;
		hoveredProps = undefined;
		// `expanded`/`focused` are deliberately preserved across election changes (see the click-dummy's
		// own comment: "the level path is preserved") — only date/Stimme/hover reset.
	}
	function onDateChange(value: string) {
		selectedDate = value;
		hoveredProps = undefined;
	}

	const electionOptions = $derived<SelectOption[]>([
		...data.electionTypes.map((t) => ({
			value: String(t.electionType),
			label: t.electionDescription
		})),
		...data.localVoteTypes.map((t) => ({
			value: String(t),
			label: t === BUERGERENTSCHEID ? m.local_vote_questions() : m.local_vote_mayors()
		}))
	]);
	const dateOptions = $derived<SelectOption[]>(
		datesForType.map((d) => ({ value: d, label: formatDate(d) }))
	);
	const stimmeTabs = $derived<Tab[] | null>(
		// Stimmensplitting compares both votes, so there's no single Stimme to pick.
		hasTwoVotes && !splitting
			? [
					{
						key: 'e',
						label: m.map_erststimmen(),
						short: m.map_erststimmen_short(),
						active: selectedVoteType === '0',
						onClick: () => {
							selectedVoteType = '0';
							hoveredProps = undefined;
						}
					},
					{
						key: 'z',
						label: m.map_zweitstimmen(),
						short: m.map_zweitstimmen_short(),
						active: selectedVoteType === '1',
						onClick: () => {
							selectedVoteType = '1';
							hoveredProps = undefined;
						}
					}
				]
			: null
	);

	// ---- Colouring mode + Hochburg party ------------------------------------------------------

	const modes = $derived<ModeItem[]>(
		VISUAL_MODES.map((mode) => {
			const available =
				(mode !== 'Stimmensplitting' || hasTwoVotes) &&
				(mode !== 'Veränderung' || compareDates.length > 0);
			return {
				key: mode,
				label: visualModeLabel(mode),
				hint: visualModeHint(mode, available),
				disabled: !available,
				active: selectedVisualMode === mode,
				onClick: () => {
					selectedVisualMode = mode;
					hoveredProps = undefined;
				}
			};
		})
	);

	let parties = $state<{ nameShort: string; partyFamilyId: number }[]>([]);
	let selectedParty = $state<string>(shared.partei ?? '');
	$effect(() => {
		if (!usesParty || !selectedDate) return;
		// Capture reactive reads before untrack() — see the note above the breakdown-fetch effect
		// further down for why the client.query(...) call itself needs to be untracked, and why what
		// it depends on must be read outside of that.
		const args = { electionType: selectedElectionType, date: selectedDate };
		let stale = false;
		untrack(() =>
			client.query.parties({ __args: args, nameShort: true, partyFamilyId: true }).then((rows) => {
				untrack(() => {
					if (stale) return;
					parties = rows as { nameShort: string; partyFamilyId: number }[];
					if (!rows.some((p) => p.nameShort === selectedParty) && !changeMetric)
						selectedParty = rows[0]?.nameShort ?? '';
				});
			})
		);
		return () => {
			stale = true;
		};
	});
	/** Names differ between elections and lists, the family is what the map colours by. */
	const selectedFamily = $derived(
		parties.find((p) => p.nameShort === selectedParty)?.partyFamilyId
	);
	/** Veränderung can also compare turnout or the strongest/second-strongest party instead of one
	 * party's share — offered as extra entries at the top of the party select, stored in
	 * `selectedParty` (no party is called like these). */
	const CHANGE_METRICS = ['Wahlbeteiligung', 'Stärkste Partei', '2. Stärkste Partei'] as const;
	type ChangeMetric = (typeof CHANGE_METRICS)[number];

	const changeMetric = $derived(
		changing && (CHANGE_METRICS as readonly string[]).includes(selectedParty)
			? (selectedParty as ChangeMetric)
			: null
	);

	// Leaving Veränderung with a metric selected: back to a real party.
	$effect(() => {
		if (!changing && (CHANGE_METRICS as readonly string[]).includes(selectedParty))
			selectedParty = untrack(() => parties[0]?.nameShort ?? '');
	});
	/** The party select's current choice as display text (a metric's translated name, or the party). */
	const selectedPartyLabel = $derived(changeMetric ? visualModeLabel(changeMetric) : selectedParty);
	const hochburgPartyOptions = $derived<SelectOption[] | null>(
		usesParty
			? [
					...(changing ? CHANGE_METRICS.map((v) => ({ value: v, label: visualModeLabel(v) })) : []),
					...parties.map((p) => ({ value: p.nameShort, label: p.nameShort }))
				]
			: null
	);
	function onHbPartyChange(value: string) {
		selectedParty = value;
		hoveredProps = undefined;
	}
	const compareOptions = $derived<SelectOption[] | null>(
		changing ? compareDates.map((d) => ({ value: d, label: formatDate(d) })) : null
	);
	function onCompareChange(value: string) {
		selectedCompareDate = value;
		hoveredProps = undefined;
	}
	/** Year of the comparison election, for short labels ("ggü. 2021"). */
	const compareYear = $derived(selectedCompareDate.slice(0, 4));

	// Regionalwahl only elects in the Verband Region Stuttgart, not statewide — unlike every other
	// election type here, so the Gemeinde-grain geometry below needs to be told which Gemeinden that
	// actually covers (see eligibleGemeinden's doc comment; it isn't a clean Kreis-level boundary, so
	// this can't just be a hardcoded rs-prefix list). `null` (not yet fetched, or not Regionalwahl) means
	// "don't filter" — every other election type covers ~all of Baden-Württemberg's Gemeinden anyway.
	const REGIONALWAHL_TYPE = 4;
	// Kreisfreie Städte are their own Kreis (see KREISFREIE_STADT_RS's doc comment) and so never hold a
	// Kreistagswahl of their own — used by the hover card below to explain that explicitly rather than
	// just showing no data.
	const KREISTAGSWAHL_TYPE = 5;
	const GEMEINDERATSWAHL_TYPE = 6;
	/** Gemeinden with data for the selected election — fetched for every election (the panel's
	 * missing-results note needs it), but only *filters the map* for Regionalwahl. */
	let gemeindenWithData = $state<Set<number> | null>(null);
	const eligibleGemeindeRs = $derived(
		selectedElectionType === REGIONALWAHL_TYPE ? gemeindenWithData : null
	);
	$effect(() => {
		gemeindenWithData = null;
		if (!selectedDate || !selectedElectionType) return;
		const args = { electionType: selectedElectionType, date: selectedDate };
		untrack(() =>
			client.query.eligibleGemeinden({ __args: args, rsList: true }).then((result) => {
				untrack(() => {
					// Ignore a response that arrives after the user already switched elsewhere.
					if (args.electionType !== selectedElectionType || args.date !== selectedDate) return;
					gemeindenWithData = new Set((result.rsList as string[]).map(Number));
				});
			})
		);
	});
	/** Every Gemeinde rs in the geometry — the "should have data" baseline for the missing note. */
	let allGemeindeRs = $state<number[] | null>(null);
	$effect(() => {
		untrack(() =>
			loadGeo(GEO_URL.gemeinde).then((geo) => {
				allGemeindeRs = geo.features.map((f) => Number(f.properties?.rs));
			})
		);
	});

	// ---- Drill hierarchy (Land → Regierungsbezirk → Kreis → Gemeinde → Wahlbezirk) -----------
	//
	// Every drilled-into region stays expanded independently (see `expanded` below) — a further
	// evolution of the click-dummy's single linear `path`/`open()`/`goTo()` model (Klickdummy
	// Kartenansicht.dc.html lines 443–460) to support multiple simultaneously drilled-into branches.
	// See src/lib/map/path.ts's doc comment.

	/** Every region the user has drilled into so far — each one's own shape is replaced by its children
	 * on the map. Independent of each other: expanding Karlsruhe and then Stuttgart leaves *both*
	 * subdivided into their Kreise at once, matching "a click only affects the region I'm clicking in" —
	 * it never collapses a previously-expanded sibling. Only reset wipes this back to empty (the
	 * initial view: all four Regierungsbezirke, whole). */
	let expanded = $state<PathEntry[]>([]);
	/** The region the left panel currently shows stats for — independent of `expanded` above (a leaf
	 * click, e.g. a Gemeinde with no children of its own, focuses it without expanding anything). */
	let focused = $state<PathEntry>(LAND_ROOT);
	/** The Gemeinden that open into their Wahlbezirke — only where we have their boundaries. */
	const bezirkGemeinden = $derived(wahlbezirkGemeinden(selectedDate));
	const hasKids = (level: MapLevel, rs: number | null) => hasChildren(level, rs, bezirkGemeinden);
	const leaf = $derived(!hasKids(focused.level, focused.rs));
	// Switching to an election without a Gemeinde's Wahlbezirke: it becomes a plain Gemeinde again.
	// To one with them: the focused Gemeinde opens into them, as it does when clicked.
	$effect(() => {
		const cities = bezirkGemeinden;
		untrack(() => {
			const stale = (n: PathEntry) => n.level === 'Gemeinde' && n.rs !== null && !cities.has(n.rs);
			const parent = expanded.find((n) => stale(n) && n.rs === focused.rs);
			if (focused.level === 'Wahlbezirk' && parent) focused = parent;
			if (expanded.some(stale)) expanded = expanded.filter((n) => !stale(n));
			const gained = focused.level === 'Gemeinde' && hasKids('Gemeinde', focused.rs);
			if (gained && !expanded.some((n) => n.level === 'Gemeinde' && n.rs === focused.rs))
				expanded = [...expanded, focused];
		});
	});

	function parentLevelOf(level: MapLevel): MapLevel {
		switch (level) {
			case 'Regierungsbezirk':
				return 'Land';
			case 'Kreis':
				return 'Regierungsbezirk';
			case 'Gemeinde':
				return 'Kreis';
			case 'Wahlbezirk':
				return 'Gemeinde';
			default:
				return 'Land';
		}
	}
	/** The rs a node's parent would have. `rsPrefix` returns just the bare leading digits (e.g. "81"),
	 * but a Regierungsbezirk/Kreis's own `rs` is that prefix zero-padded back out to full length (e.g.
	 * 81000000000) — see rs.ts's doc comment — so it must be re-padded here to match what's actually
	 * stored in `expanded`/on the geojson features. */
	function parentRsOf(entry: PathEntry): number | null {
		switch (entry.level) {
			case 'Kreis':
				return Number(rsPrefix(entry.rs!, 2).padEnd(11, '0'));
			case 'Gemeinde':
				return Number(rsPrefix(entry.rs!, 4).padEnd(11, '0'));
			case 'Wahlbezirk':
				return entry.rs;
			default:
				return null;
		}
	}
	/** Every ancestor of `focused` is, by construction, already in `expanded` (you can only click —
	 * and so focus — a region that's currently rendered, which requires its parent to already be
	 * expanded) — so the breadcrumb is just that chain, looked up rather than separately tracked. */
	function ancestorChain(node: PathEntry): PathEntry[] {
		const chain: PathEntry[] = [node];
		let current = node;
		while (current.level !== 'Land') {
			const pLevel = parentLevelOf(current.level);
			const parent: PathEntry =
				pLevel === 'Land'
					? LAND_ROOT
					: (expanded.find((n) => n.level === pLevel && n.rs === parentRsOf(current)) ?? LAND_ROOT);
			// A kreisfreie Stadt's Kreis-level ancestor is the exact same polygon as its Gemeinde entry
			// already at the front of the chain (see KREISFREIE_STADT_RS/handleFeatureClick) — skip
			// adding it a second time, but keep walking up from it so its own ancestors (the
			// Regierungsbezirk) still get added normally.
			const isRedundantKreisfreiCrumb =
				parent.level === 'Kreis' &&
				KREISFREIE_STADT_RS.has(parent.rs ?? -1) &&
				parent.rs === chain[0].rs;
			if (!isRedundantKreisfreiCrumb) chain.unshift(parent);
			current = parent;
		}
		return chain;
	}
	const focusedChain = $derived(ancestorChain(focused));
	const crumbs = $derived(
		focusedChain.map((p, i, arr) => ({ name: p.name, current: i === arr.length - 1 }))
	);
	const canGoUp = $derived(focused.level !== 'Land');
	const panelParentEntry = $derived(
		focusedChain.length > 1 ? focusedChain[focusedChain.length - 2] : null
	);

	/** The toolbar's Ebene: the coarsest grain the map ever shows. The mosaic (see the
	 * geometry-loading effect) starts with every region at this grain — "Gemeinde" shows every
	 * Gemeinde state-wide, never a whole Kreis or Regierungsbezirk — and clicks only drill further
	 * down from there, so the Ebene stays true however far the user drills. */
	let baseLevel = $state<MapLevel>(
		shared.ebene && shared.ebene !== 'Wahlkreis' ? shared.ebene : 'Regierungsbezirk'
	);
	const LEVEL_DEPTH: Record<MapLevel, number> = {
		Land: 0,
		Regierungsbezirk: 1,
		Kreis: 2,
		Gemeinde: 3,
		Wahlbezirk: 4
	};
	// Never 'Land' — Land always has children, so this is always one of the four levels below it.
	// Focused on a region coarser than the Ebene (e.g. a Regierungsbezirk breadcrumb while on
	// "Gemeinde"), its children are still drawn at the Ebene's grain.
	const displayLevel = $derived.by((): MapLevel => {
		if (leaf) return focused.level;
		const child = childLevel(focused.level)!;
		return LEVEL_DEPTH[child] >= LEVEL_DEPTH[baseLevel] ? child : baseLevel;
	});

	/** A click always affects only the region clicked: it focuses it and — if it has children — adds
	 * it to `expanded`, never touching any other region's expansion (see the mosaic built in the
	 * geometry-loading effect below). The clicked feature carries its own `__grain` (tagged when the
	 * mosaic was built), which is what makes this work for *any* currently-rendered region, not just
	 * the current focus's own children — clicking a still-whole sibling Regierungsbezirk expands
	 * *that* one directly, alongside whatever was already expanded. */
	/** Computes whatever RB/Kreis ancestors of `entry` are missing from `expanded` — needed when the
	 * Ebene is finer than Regierungsbezirk: the mosaic then starts with (say) every Gemeinde already
	 * shown, so a click on one never went through its Kreis/Regierungsbezirk first, yet the breadcrumb
	 * (see `ancestorChain`) is built from `expanded`. Deliberately read-only (returns the entries to add
	 * instead of writing `expanded` itself): `handleFeatureClick` awaits this *before* touching any
	 * reactive state, so `focused`/`expanded` both land in one atomic update once this
	 * resolves — see that function's own comment for why a two-step update breaks the map. Under normal
	 * step-by-step drilling this always returns `[]`, since every ancestor is already in `expanded` by
	 * construction (see the module doc above). */
	async function missingAncestors(entry: PathEntry): Promise<PathEntry[]> {
		const toAdd: PathEntry[] = [];
		if (entry.level === 'Kreis' || entry.level === 'Gemeinde') {
			const rbRs = Number(rsPrefix(entry.rs!, 2).padEnd(11, '0'));
			if (!expanded.some((n) => n.level === 'Regierungsbezirk' && n.rs === rbRs)) {
				const rbGeo = await loadGeo(GEO_URL.regierungsbezirk);
				const feature = rbGeo.features.find((f) => Number(f.properties?.rs) === rbRs);
				toAdd.push({
					level: 'Regierungsbezirk',
					rs: rbRs,
					name: String(feature?.properties?.name ?? '')
				});
			}
		}
		if (entry.level === 'Gemeinde') {
			const kreisRs = Number(rsPrefix(entry.rs!, 4).padEnd(11, '0'));
			if (!expanded.some((n) => n.level === 'Kreis' && n.rs === kreisRs)) {
				const kreisGeo = await loadGeo(GEO_URL.kreis);
				const feature = kreisGeo.features.find((f) => Number(f.properties?.rs) === kreisRs);
				toAdd.push({ level: 'Kreis', rs: kreisRs, name: String(feature?.properties?.name ?? '') });
			}
		}
		return toAdd;
	}

	/** Resolving `missingAncestors` needs an `await` (it may have to fetch Kreis geometry that was never
	 * loaded), so `handleFeatureClick` itself is async and awaits it *before* writing `focused`/
	 * `expanded` — both are then set together in one synchronous block, so the mosaic-building effect
	 * and `scopedGeojson` (fit bounds) never see a focus whose ancestors aren't expanded yet (MapLibre's
	 * camera would fit to a degenerate empty bbox and never recover). */
	async function handleFeatureClick(properties: Record<string, unknown>) {
		if (wahlkreisActive) {
			selectedWahlkreis = {
				ref: String(properties.ref ?? ''),
				name: String(properties.name ?? '')
			};
			return;
		}
		const grain = properties.__grain as MapLevel | undefined;
		if (!grain) return;

		// A kreisfreie Stadt's Kreis and its single Gemeinde are the exact same polygon — skip straight
		// to Gemeinde level on a Kreis-grain click instead of requiring a second, visually no-op click to
		// reach the identically-shaped Gemeinde view. The Kreis level still gets recorded in `expanded`
		// (unfocused) purely so the existing mosaic-building effect's per-grain exclusion logic — keyed
		// off `expanded`'s levels — keeps swapping this Kreis's shape for its Gemeinde child unmodified.
		if (grain === 'Kreis' && KREISFREIE_STADT_RS.has(Number(properties.rs))) {
			const rs = Number(properties.rs);
			const name = String(properties.name ?? '');
			const gemeindeEntry: PathEntry = { level: 'Gemeinde', rs, name };
			const toAdd: PathEntry[] = [];
			if (!expanded.some((n) => n.level === 'Kreis' && n.rs === rs)) {
				toAdd.push({ level: 'Kreis', rs, name });
			}
			if (hasKids('Gemeinde', rs) && !expanded.some((n) => n.level === 'Gemeinde' && n.rs === rs)) {
				toAdd.push(gemeindeEntry);
			}
			const ancestors = await missingAncestors({ level: 'Kreis', rs, name });
			focused = gemeindeEntry;
			if (ancestors.length > 0 || toAdd.length > 0)
				expanded = [...expanded, ...ancestors, ...toAdd];
			hoveredProps = undefined;
			return;
		}

		const entry: PathEntry =
			grain === 'Wahlbezirk'
				? {
						level: 'Wahlbezirk',
						rs: Number(properties.gemeinde ?? STUTTGART_RS),
						stationKey: String(properties.AWBEZ_T ?? ''),
						name: String(properties.name ?? '')
					}
				: { level: grain, rs: Number(properties.rs), name: String(properties.name ?? '') };
		const toAdd: PathEntry[] =
			hasKids(entry.level, entry.rs) &&
			!expanded.some((n) => n.level === entry.level && n.rs === entry.rs)
				? [entry]
				: [];
		const ancestors = await missingAncestors(entry);
		focused = entry;
		if (ancestors.length > 0 || toAdd.length > 0) expanded = [...expanded, ...ancestors, ...toAdd];
		hoveredProps = undefined;
	}
	/** Whether `node` sits strictly below `ancestor` in the drill hierarchy (not `ancestor` itself) —
	 * used by `collapseTo` to prune deeper expansions when navigating back up, without touching
	 * `ancestor`'s own expansion or any independent sibling branch. */
	function isStrictDescendantOf(node: PathEntry, ancestor: PathEntry): boolean {
		let current = node;
		while (current.level !== 'Land') {
			const pLevel = parentLevelOf(current.level);
			const pRs = pLevel === 'Land' ? null : parentRsOf(current);
			if (pLevel === ancestor.level && pRs === ancestor.rs) return true;
			if (pLevel === 'Land') break;
			current = { level: pLevel, rs: pRs, name: '' };
		}
		return false;
	}
	/** Navigating back up to `entry` (via a breadcrumb or the "up" button) re-collapses whatever was
	 * drilled into *below* it — e.g. going from a Gemeinde back up to its Regierungsbezirk collapses
	 * that Kreis's Gemeinde-level expansion too, since the Kreis is no longer the focus. Independent
	 * sibling branches (other expanded regions elsewhere in the mosaic) are untouched — only `entry`'s
	 * own descendants are pruned from `expanded`; `entry` itself stays expanded so it keeps showing its
	 * own children. */
	function collapseTo(entry: PathEntry) {
		focused = entry;
		expanded = expanded.filter((n) => !isStrictDescendantOf(n, entry));
		hoveredProps = undefined;
	}
	function goUp() {
		if (panelParentEntry) collapseTo(panelParentEntry);
	}
	/** `index` into `focusedChain`/`crumbs` (Land first, current focus last) — matches BreadcrumbPill's
	 * contract of clicking one of the rendered crumbs. */
	function goTo(index: number) {
		const entry = focusedChain[index];
		if (entry) collapseTo(entry);
	}
	function resetView() {
		expanded = [];
		focused = LAND_ROOT;
		wahlkreisActive = false;
		selectedWahlkreis = null;
		baseLevel = 'Regierungsbezirk';
		hoveredProps = undefined;
	}

	const EBENE_LEVELS: MapLevel[] = ['Regierungsbezirk', 'Kreis', 'Gemeinde'];
	/** `'Wahlkreis'` is a value the Ebene select can take alongside the three real `MapLevel`s — it has
	 * no place in the rs hierarchy (see `wahlkreisActive` below), so it's handled as a string literal
	 * here rather than added to `MapLevel` itself. */
	function onEbeneChange(value: string) {
		selectedWahlkreis = null;
		if (value === 'Wahlkreis') {
			// The left panel keeps showing the rs-hierarchy scope until a Wahlkreis is clicked (see
			// `selectedWahlkreis`) — Wahlkreis only swaps the map's geometry/colouring, not the drill state (`expanded`/`focused`
			// are left untouched, matching the previous standalone toggle's behaviour).
			wahlkreisActive = true;
			hoveredProps = undefined;
			return;
		}
		if (value !== 'Regierungsbezirk' && value !== 'Kreis' && value !== 'Gemeinde') return;
		expanded = [];
		focused = LAND_ROOT;
		baseLevel = value;
		wahlkreisActive = false;
		hoveredProps = undefined;
	}

	// Wahlkreis is an electoral-district view with no place in the rs hierarchy above — reachable only
	// for Bundestags-/Landtagswahl, as one of the Ebene select's options (see `ebeneOptions`) rather
	// than a separate toggle (confirmed with the user).
	let wahlkreisActive = $state(untrack(() => shared.ebene === 'Wahlkreis' && isBundestagOrLandtag));
	/** The clicked Wahlkreis (keyed by `ref`), shown in the left panel instead of `focused` while the
	 * Wahlkreis view is active. Kept apart from `focused`/`expanded` since a Wahlkreis isn't part of
	 * the rs hierarchy; cleared whenever the election, Ebene or view is reset (refs differ between
	 * Bundestag and Landtag). */
	let selectedWahlkreis = $state<{ ref: string; name: string } | null>(null);
	const panelWk = $derived(wahlkreisActive ? selectedWahlkreis : null);

	// ---- Shareable links ----------------------------------------------------------------------

	/** Regions drilled into besides the focused one, for the link: only the deepest of each branch, and
	 * only where it shows on the map (a finer Ebene draws the children of every region anyway). */
	const furtherExpanded = $derived(
		expanded
			.filter(
				(n) =>
					n.rs !== focused.rs &&
					LEVEL_DEPTH[n.level] >= LEVEL_DEPTH[baseLevel] &&
					!focusedChain.some((f) => f.level === n.level && f.rs === n.rs) &&
					!expanded.some((other) => isStrictDescendantOf(other, n))
			)
			.map((n) => n.rs!)
	);

	/** Rebuilds a shared link's regions, then opens what was open in its panel: showing another region
	 * closes that, so it has to wait until the focus has arrived there. */
	async function restoreShared() {
		await restoreSharedFocus();
		await tick();
		if (shared.sonstige) sonstigeExpanded = true;
		if (shared.liste && candidatesAvailable) candidateParty = shared.liste;
	}

	/** Rebuilds a shared link's focused region (`gebiet`/`wb`/`wk`) and the further ones (`offen`) the
	 * same way clicking down to them would: every ancestor with children expanded, the region itself
	 * focused. Region names come from the geo files; a link naming a region that doesn't exist is just
	 * ignored. */
	async function restoreSharedFocus() {
		if (shared.gebiet) await focusRs(shared.gebiet, shared.wb, wahlkreisActive);
		if (wahlkreisActive) {
			if (!shared.wk) return;
			const geo = await loadGeo(
				selectedElectionType === 3 ? GEO_URL.wahlkreisLandtag : GEO_URL.wahlkreisBundestag
			);
			const f = geo.features.find((f) => String(f.properties?.ref) === shared.wk);
			if (f) selectedWahlkreis = { ref: shared.wk, name: String(f.properties?.name ?? '') };
			return;
		}
		const further = (await Promise.all((shared.offen ?? []).map(chainTo))).flat();
		const isOpen = (n: PathEntry) => expanded.some((o) => o.level === n.level && o.rs === n.rs);
		for (const n of further)
			if (n && hasKids(n.level, n.rs) && !isOpen(n)) expanded = [...expanded, n];
	}

	/** `rs` (a Regierungsbezirk, Kreis or Gemeinde) below its ancestors, coarsest first; null if there is
	 * no such region. */
	async function chainTo(rs: number): Promise<PathEntry[] | null> {
		const level = levelOfRs(rs);
		if (!level) return null;
		const [rbGeo, kreisGeo, gemeindeGeo] = await Promise.all([
			loadGeo(GEO_URL.regierungsbezirk),
			loadGeo(GEO_URL.kreis),
			loadGeo(GEO_URL.gemeinde)
		]);
		const nameIn = (geo: FeatureCollection, key: number) => {
			const name = geo.features.find((f) => Number(f.properties?.rs) === key)?.properties?.name;
			return name == null ? null : String(name);
		};
		const rbRs = Number(rsPrefix(rs, 2).padEnd(11, '0'));
		const kreisRs = Number(rsPrefix(rs, 4).padEnd(11, '0'));
		const chain: PathEntry[] = [];
		const add = (lvl: MapLevel, key: number, name: string | null) => {
			if (name === null) return false;
			chain.push({ level: lvl, rs: key, name });
			return true;
		};
		if (!add('Regierungsbezirk', rbRs, nameIn(rbGeo, rbRs))) return null;
		if (level !== 'Regierungsbezirk' && !add('Kreis', kreisRs, nameIn(kreisGeo, kreisRs)))
			return null;
		if (level === 'Gemeinde' && !add('Gemeinde', rs, nameIn(gemeindeGeo, rs))) return null;
		return chain;
	}

	/** Drills the map to `rs` exactly like clicking down to it — optionally on to one of its Wahlbezirke
	 * (`wb` = AWBEZ_T). Used by the shared-link restore and the search box. A place lives in the rs
	 * hierarchy, so this leaves the Wahlkreis view unless told to keep it (the panel there shows the
	 * place until a Wahlkreis is clicked). */
	async function focusRs(rs: number, wb?: string, keepWahlkreise = false) {
		const chain = await chainTo(rs);
		if (!chain) return;

		let focus = chain[chain.length - 1];
		const wbUrl = wb && bezirkGemeinden.has(rs) ? wahlbezirkeUrl(selectedDate) : null;
		if (wbUrl) {
			const f = (await loadGeo(wbUrl)).features.find((f) => f.properties?.AWBEZ_T === wb);
			if (f) {
				const name = String(f.properties?.name ?? '');
				focus = { level: 'Wahlbezirk', rs, stationKey: wb, name };
			}
		}
		wahlkreisActive = keepWahlkreise;
		selectedWahlkreis = null;
		hoveredProps = undefined;
		expanded = chain.filter((e) => hasKids(e.level, e.rs));
		focused = focus;
	}

	// ---- Search ---------------------------------------------------------------------------------

	/** Every Regierungsbezirk, Kreis and Gemeinde by name, for the search box — built once from the
	 * geo files (cached by loadGeo, and loaded by the map anyway). */
	let searchablePlaces = $state<Place[]>([]);
	/** Every Gemeinde's geometry by rs — Punkte scatters its dots in these. Set once, never mutated. */
	let gemeindeFeatures = $state.raw<ReadonlyMap<number, Feature> | null>(null);
	onMount(() => {
		Promise.all([
			loadGeo(GEO_URL.regierungsbezirk),
			loadGeo(GEO_URL.kreis),
			loadGeo(GEO_URL.gemeinde)
		]).then(([rbGeo, kreisGeo, gemeindeGeo]) => {
			gemeindeFeatures = new Map(gemeindeGeo.features.map((f) => [Number(f.properties?.rs), f]));
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- plain local lookup, built and consumed within this callback
			const names = new Map<number, string>();
			for (const geo of [rbGeo, kreisGeo, gemeindeGeo])
				for (const f of geo.features)
					names.set(Number(f.properties?.rs), String(f.properties?.name));
			const nameOf = (rs: number, digits: 2 | 4) =>
				names.get(Number(rsPrefix(rs, digits).padEnd(11, '0'))) ?? '';
			// One entry per rs: a kreisfreie Stadt is in both kreis.json and gemeinde.json, and — like a
			// map click — is focused as its Gemeinde (see levelOfRs).
			searchablePlaces = [...names].flatMap(([rs, name]): Place[] => {
				const level = levelOfRs(rs);
				if (!level) return [];
				const parent =
					level === 'Regierungsbezirk'
						? LAND_ROOT.name
						: level === 'Kreis' || KREISFREIE_STADT_RS.has(rs)
							? nameOf(rs, 2)
							: nameOf(rs, 4);
				return [{ rs, name, level, parent }];
			});
		});
	});
	function findPlaces(q: string): SearchHit[] {
		return searchPlaces(searchablePlaces, q, 6).map((p) => ({
			id: `p-${p.rs}`,
			primary: p.name,
			secondary: `${levelSingular(p.level)} · ${p.parent.replace(/^Regierungsbezirk /, m.map_search_rb_prefix() + ' ')}`,
			pick: () => void focusRs(p.rs)
		}));
	}
	async function findPeople(q: string): Promise<SearchHit[]> {
		const hits = await client.query.searchCandidates({
			__args: { q },
			name: true,
			party: true,
			rs: true,
			electionType: true,
			date: true
		});
		const placeName = (rs: number) => searchablePlaces.find((p) => p.rs === rs)?.name ?? '';
		return (hits as unknown as CandidateHit[]).map((h, i) => {
			const rs = Number(h.rs);
			const election = data.electionTypes.find((t) => t.electionType === h.electionType);
			return {
				id: `c-${h.rs}-${i}`,
				primary: h.name,
				secondary: [
					h.party,
					placeName(rs),
					`${election?.electionDescription ?? ''} ${h.date.slice(0, 4)}`
				]
					.filter(Boolean)
					.join(' · '),
				// An elected candidate belongs to one election — switch to it, then jump to the Gemeinde.
				pick: () => {
					if (selectedElectionType !== h.electionType) onElectionChange(String(h.electionType));
					selectedDate = h.date;
					void focusRs(rs);
				}
			};
		});
	}

	/** Only start writing the URL once the shared focus is restored — otherwise the first write would
	 * replace the incoming link's `gebiet` with the not-yet-restored Land root. */
	let urlSyncReady = $state(false);
	onMount(() => {
		restoreShared()
			.catch(() => {})
			.finally(() => (urlSyncReady = true));
	});

	$effect(() => {
		if (!urlSyncReady) return;
		const state: ShareState = {
			wahl: selectedElectionType || undefined,
			datum: selectedDate || undefined,
			// Also in Stimmensplitting, which shows both: the next mode goes on with the chosen one.
			stimme: hasTwoVotes ? selectedVoteType : undefined,
			modus: selectedVisualMode,
			vergleich: changing ? selectedCompareDate || undefined : undefined,
			werte: absoluteValues ? 'absolut' : undefined,
			partei: usesParty ? selectedParty || undefined : undefined,
			ebene: wahlkreisActive
				? 'Wahlkreis'
				: baseLevel !== 'Regierungsbezirk'
					? (baseLevel as ShareEbene)
					: undefined,
			// Also in the Wahlkreis view, whose panel shows it until a Wahlkreis is clicked.
			gebiet: focused.rs ?? undefined,
			wb: focused.level === 'Wahlbezirk' ? focused.stationKey : undefined,
			wk: panelWk?.ref,
			offen: wahlkreisActive ? undefined : furtherExpanded,
			liste: candidatesAvailable ? (candidateParty ?? undefined) : undefined,
			sonstige: sonstigeExpanded || undefined
		};
		// Writing the address would abort a navigation to another page. If that one comes to nothing,
		// this runs again.
		const leaving = navigating.to !== null;
		const qs = writeShareParams({ ...state, embed: embed || undefined });
		untrack(() => {
			viewQs = writeShareParams(state);
			lastMapView.qs = viewQs;
			const search = qs ? `?${qs}` : '';

			// Not page.url: shallow navigation leaves it at the address the page was opened with.
			if (!leaving && search !== location.search)
				goto(`${resolve('/')}${search}`, { shallow: true, replace: true, state: page.state });
		});
	});

	/** The current view's query string without `embed` — for the embed code and the embed's link
	 * back to the full map. */
	let viewQs = $state('');
	const viewHref = $derived(`${resolve('/')}${viewQs ? `?${viewQs}` : ''}`);
	const embedCode = $derived(
		`<iframe src="${page.url.origin}${resolve('/')}?${viewQs ? `${viewQs}&` : ''}embed=1" ` +
			`title="${m.map_brand_name()} ${m.map_brand_region()}" width="100%" height="600" ` +
			`style="border:0" loading="lazy"></iframe>`
	);

	// ---- Election night ------------------------------------------------------------------------
	// While a crawl of the shown election runs (or the admin schedule covers now), poll its status
	// every minute, otherwise every few minutes, so a map opened before the count notices its start;
	// once a newer run has finished, offer a reload — the whole view is in the URL, so nothing is lost.
	// Embeds reload on their own, since nobody is there to click.

	const LIVE_POLL_MS = 60_000;
	/** While nothing is live, every fifth time: the map may have been open since before the count. */
	const IDLE_POLLS = 5;
	let live = $state<LiveStatus | null>(null);
	let liveFirstUpdate = $state<string | null | undefined>(undefined);
	$effect(() => {
		const et = selectedElectionType;
		const d = selectedDate;
		live = null;
		liveFirstUpdate = undefined;
		if (!et || !d) return;
		let stopped = false;
		const poll = async () => {
			const res = await fetch(
				`/api/live?${new URLSearchParams({ wahl: String(et), datum: d })}`
			).catch(() => null);
			if (!res?.ok) return;
			const status = (await res.json()) as LiveStatus;
			if (stopped) return;
			if (liveFirstUpdate === undefined) liveFirstUpdate = status.updatedAt;
			live = status;
			if (embed && status.updatedAt !== liveFirstUpdate) location.reload();
		};
		void poll();
		let ticks = 0;
		const timer = setInterval(() => {
			if (live?.live || ++ticks % IDLE_POLLS === 0) void poll();
		}, LIVE_POLL_MS);
		return () => {
			stopped = true;
			clearInterval(timer);
		};
	});
	const liveText = $derived(
		live
			? [
					m.live_counting({ n: fmtNum(live.gemeinden), total: fmtNum(live.total) }),
					live.updatedAt ? m.live_as_of({ time: formatBerlin(new Date(live.updatedAt)) }) : null
				]
					.filter(Boolean)
					.join(' · ')
			: ''
	);

	const liveNewer = $derived(
		live !== null && liveFirstUpdate !== undefined && live.updatedAt !== liveFirstUpdate
	);

	function levelSingular(level: MapLevel): string {
		switch (level) {
			case 'Land':
				return m.map_level_land();
			case 'Regierungsbezirk':
				return m.map_mode_regierungsbezirk();
			case 'Kreis':
				return m.map_mode_kreis();
			case 'Gemeinde':
				return m.map_mode_gemeinde();
			case 'Wahlbezirk':
				return m.map_mode_wahlbezirk();
		}
	}
	function levelPlural(level: MapLevel): string {
		switch (level) {
			case 'Land':
				return m.map_level_plural_land();
			case 'Regierungsbezirk':
				return m.map_level_plural_regierungsbezirk();
			case 'Kreis':
				return m.map_level_plural_kreis();
			case 'Gemeinde':
				return m.map_level_plural_gemeinde();
			case 'Wahlbezirk':
				return m.map_level_plural_wahlbezirk();
		}
	}
	// Only Regierungsbezirk/Kreis/Gemeinde are offered as hierarchical jump targets — Wahlbezirk data
	// only exists for a few cities (see wahlbezirkGemeinden), so a state-wide "show every Wahlbezirk"
	// view wouldn't be coherent (reached normally, by drilling into one of them, the select just shows
	// nothing matching). Wahlkreis is appended as a further option, only for Bundestags-/Landtagswahl.
	const ebeneOptions = $derived<SelectOption[]>([
		...EBENE_LEVELS.map((lvl) => ({ value: lvl, label: levelSingular(lvl) })),
		...(isBundestagOrLandtag ? [{ value: 'Wahlkreis', label: m.map_mode_wahlkreis() }] : [])
	]);
	// The Ebene is the coarsest grain on the map (see `baseLevel`), not the focused region's level.
	const selectedEbeneValue = $derived(wahlkreisActive ? 'Wahlkreis' : baseLevel);

	// ---- Geometry loading ----------------------------------------------------------------------

	// Holds the pending promise, not the result: the map's first render asks for the same file from two
	// places at once, and caching only the result downloaded it twice.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- plain imperative cache, never read reactively/from the template
	const geoCache = new Map<string, Promise<FeatureCollection>>();
	function loadGeo(url: string): Promise<FeatureCollection> {
		let geo = geoCache.get(url);
		if (!geo) {
			geo = fetch(url).then((r) => {
				if (!r.ok) throw new Error(`${url}: ${r.status}`);
				return r.json() as Promise<FeatureCollection>;
			});
			geoCache.set(url, geo);
			// A failed load must not stay cached, or the map could never retry it.
			geo.catch(() => geoCache.delete(url));
		}
		return geo;
	}

	/** Tags a feature with which grain it came from — a clicked feature's `__grain` property is what
	 * lets `handleFeatureClick` above resolve a click on *any* rendered region, not just the current
	 * scope's own children (see the mosaic built below). */
	/** The Gemeinde a Wahlbezirk feature belongs to (Stuttgart's own files carry none). */
	const gemeindeOf = (f: Feature) => Number(f.properties?.gemeinde ?? STUTTGART_RS);

	function tagGrain(f: Feature, grain: MapLevel): Feature {
		return { ...f, properties: { ...f.properties, __grain: grain } };
	}

	// `displayGeojson` is a *mosaic*, built from every independently `expanded` region: start from the
	// whole state at Regierungsbezirk grain, and for each expanded node, swap its own shape for its
	// children at the next finer grain, with their own real data (not dimmed placeholders) — e.g.
	// expanding Karlsruhe *and* Stuttgart shows both subdivided into their Kreise at once, while
	// Freiburg/Tübingen stay whole. Nodes can only ever be expanded via a click on something already
	// rendered (see `handleFeatureClick`), so an expanded Kreis's parent Regierungsbezirk is always
	// itself already expanded too.
	let displayGeojson = $state<FeatureCollection>({ type: 'FeatureCollection', features: [] });
	let sourceKey = $state('');
	let keyProperty = $state('rs');

	$effect(() => {
		const wk = wahlkreisActive;
		const et = selectedElectionType;
		const date = selectedDate;
		const base = baseLevel;
		const exp = expanded;
		const elig = eligibleGemeindeRs;
		const bezirkCities = bezirkGemeinden;
		// The geo files load asynchronously: a run that finishes after a newer one started must not
		// overwrite it (on a shared link, the initial Land view's first file load used to land after
		// the restored focus and reset the map to the whole Land while the panel kept the focus).
		let superseded = false;
		const cancel = () => {
			superseded = true;
		};

		if (wk) {
			const url = et === 3 ? GEO_URL.wahlkreisLandtag : GEO_URL.wahlkreisBundestag;
			loadGeo(url).then((geo) => {
				if (superseded) return;
				displayGeojson = geo;
				keyProperty = 'ref';
				sourceKey = `wahlkreis:${et}`;
			});
			return cancel;
		}

		const rbExpansions = exp.filter((n) => n.level === 'Regierungsbezirk');
		const kreisExpansions = exp.filter((n) => n.level === 'Kreis');
		// Gemeinden drilled into their Wahlbezirke.
		const bezirkExpanded = new Set(
			exp.flatMap((n) =>
				n.level === 'Gemeinde' && n.rs !== null && bezirkCities.has(n.rs) ? [n.rs] : []
			)
		);
		const wbUrl = bezirkExpanded.size > 0 ? wahlbezirkeUrl(date) : null;

		// Which grains appear at all: everything at `base`, plus the children of expanded regions.
		const showKreise = base === 'Kreis' || (base === 'Regierungsbezirk' && rbExpansions.length > 0);

		const showGemeinden = base === 'Gemeinde' || (showKreise && kreisExpansions.length > 0);

		Promise.all([
			base === 'Regierungsbezirk' ? loadGeo(GEO_URL.regierungsbezirk) : null,
			showKreise ? loadGeo(GEO_URL.kreis) : null,
			showGemeinden ? loadGeo(GEO_URL.gemeinde) : null,
			wbUrl ? loadGeo(wbUrl) : null
		]).then(([rbGeo, kreisGeo, gemeindeGeo, wbGeo]) => {
			if (superseded) return;
			const combined: Feature[] = [];

			const expandedRbPrefixes = new Set(rbExpansions.map((n) => rsPrefix(n.rs!, 2)));
			const expandedKreisPrefixes = new Set(kreisExpansions.map((n) => rsPrefix(n.rs!, 4)));

			if (rbGeo) {
				combined.push(
					...rbGeo.features
						.filter((f) => !expandedRbPrefixes.has(rsPrefix(Number(f.properties?.rs), 2)))
						.map((f) => tagGrain(f, 'Regierungsbezirk'))
				);
			}

			if (kreisGeo) {
				combined.push(
					...kreisGeo.features
						.filter((f) => {
							const rs = Number(f.properties?.rs);

							return (
								(base === 'Kreis' || expandedRbPrefixes.has(rsPrefix(rs, 2))) &&
								!expandedKreisPrefixes.has(rsPrefix(rs, 4))
							);
						})
						.map((f) => tagGrain(f, 'Kreis'))
				);
			}

			if (gemeindeGeo) {
				combined.push(
					...gemeindeGeo.features
						.filter((f) => {
							const rs = Number(f.properties?.rs);

							return (
								(base === 'Gemeinde' || expandedKreisPrefixes.has(rsPrefix(rs, 4))) &&
								!bezirkExpanded.has(rs) && // Regionalwahl only covers Region Stuttgart — see `elig`'s doc comment above.
								(elig === null || elig.has(rs))
							);
						})
						.map((f) => tagGrain(f, 'Gemeinde'))
				);
			}

			if (wbGeo) {
				combined.push(
					...wbGeo.features
						.filter((f) => bezirkExpanded.has(gemeindeOf(f)))
						.map((f) => tagGrain(f, 'Wahlbezirk')) // Synthetic `rs`, so Wahlbezirk features can share the same rs-keyed source as
						// everything else instead of needing MapView to juggle a second keyProperty.
						.map((f) => ({
							...f,
							properties: {
								...f.properties,
								rs: String(f.properties?.AWBEZ_T ?? ''),
								// Map label only: in Stuttgart's own files many Bezirke share a Stadtbezirk
								// name (e.g. "Möhringen"); komm.one's names already start with the number.
								label:
									f.properties?.gemeinde === undefined
										? `${f.properties?.name ?? ''} ${f.properties?.AWBEZ_T ?? ''}`
										: String(f.properties?.name ?? '')
							}
						}))
				);
			}

			displayGeojson = { type: 'FeatureCollection', features: combined };
			keyProperty = 'rs';
			// What decides the shapes, and nothing else: redrawing them for every date would flicker.
			sourceKey = [
				`mosaic:${base}`,
				exp.map((n) => `${n.level}${n.rs}`).join(','),
				wbUrl ?? '',
				elig && showGemeinden ? `only:${date}` : ''
			].join(':');
		});
		return cancel;
	});

	/** The finest layer for whatever's currently focused — its children if it has any (already part
	 * of the mosaic above, since focusing something with children always expands it too — see
	 * `handleFeatureClick`), or just itself if it's a leaf. Drives the camera fit and the panel's own
	 * region count; labels use the full mosaic instead (see the MapView props below) since multiple
	 * branches can be expanded at once now. */
	const scopedGeojson = $derived.by((): FeatureCollection => {
		if (wahlkreisActive || focused.level === 'Land') return displayGeojson;
		if (!hasKids(focused.level, focused.rs)) {
			if (focused.level === 'Wahlbezirk') {
				return {
					type: 'FeatureCollection',
					features: displayGeojson.features.filter(
						(f) =>
							f.properties?.__grain === 'Wahlbezirk' && f.properties?.AWBEZ_T === focused.stationKey
					)
				};
			}
			return {
				type: 'FeatureCollection',
				features: displayGeojson.features.filter(
					(f) => f.properties?.__grain === 'Gemeinde' && Number(f.properties?.rs) === focused.rs
				)
			};
		}
		if (focused.level === 'Gemeinde') {
			// A Gemeinde with Wahlbezirke, expanded — its Wahlbezirke.
			return {
				type: 'FeatureCollection',
				features: displayGeojson.features.filter(
					(f) => f.properties?.__grain === 'Wahlbezirk' && gemeindeOf(f) === focused.rs
				)
			};
		}
		const childGrain = displayLevel;
		const prefixLen = focused.level === 'Regierungsbezirk' ? 2 : 4;
		const prefix = rsPrefix(focused.rs!, prefixLen);
		return {
			type: 'FeatureCollection',
			features: displayGeojson.features.filter(
				(f) =>
					f.properties?.__grain === childGrain &&
					rsPrefix(Number(f.properties?.rs), prefixLen) === prefix
			)
		};
	});
	/** The camera follows the focus; in the Wahlkreis view that's the selected Wahlkreis (the counts
	 * still use `scopedGeojson`, i.e. all of them). */
	const fitGeojson = $derived.by((): FeatureCollection => {
		if (!panelWk) return scopedGeojson;
		const ref = panelWk.ref;
		return {
			type: 'FeatureCollection',
			features: displayGeojson.features.filter((f) => String(f.properties?.ref) === ref)
		};
	});

	/** Every Regierungsbezirk's rs, loaded once — independent of `expanded`/`displayGeojson`, since the
	 * Land-wide sum below needs all four regardless of which (if any) are currently expanded elsewhere
	 * in the mosaic. */
	let allRbRs = $state<number[]>([]);
	$effect(() => {
		loadGeo(GEO_URL.regierungsbezirk).then((geo) => {
			allRbRs = geo.features.map((f) => Number(f.properties?.rs));
		});
	});

	/** Which map-mode grains are actually rendered right now — every grain any expanded region's
	 * children appear at, plus the base Regierungsbezirk layer. Colouring and breakdown data both need
	 * to cover every one of them, not just whichever is focused, since independently expanded siblings
	 * (see `expanded`) are real, hoverable/clickable regions of their own. Ordered coarsest to finest. */
	const grainsNeeded = $derived.by((): MapMode[] => {
		if (wahlkreisActive) return ['Wahlkreis'];
		const grains: MapMode[] = [];
		if (baseLevel === 'Regierungsbezirk') grains.push('Regierungsbezirk');

		const kreise =
			baseLevel === 'Kreis' ||
			(baseLevel === 'Regierungsbezirk' && expanded.some((n) => n.level === 'Regierungsbezirk'));

		if (kreise) grains.push('Kreis');
		if (baseLevel === 'Gemeinde' || (kreise && expanded.some((n) => n.level === 'Kreis')))
			grains.push('Gemeinde');
		if (expanded.some((n) => n.level === 'Gemeinde' && n.rs !== null && bezirkGemeinden.has(n.rs)))
			grains.push('Wahlbezirk');

		return grains;
	});

	// ---- Map fill colour + legend (depends on the active colouring mode/party) ----------------

	let items = $state<RegionItem[]>([]);
	let legend = $state<{
		type: 'turnout' | 'party' | 'parties' | 'diff';
		min?: number;
		max?: number;
		partyName?: string;
		color?: string;
		entries?: { name: string; color: string }[];
	} | null>(null);

	$effect(() => {
		if (!selectedDate || !selectedElectionType) return;
		// Punkte: areas are outlines only (the dots carry the data, see `dots`) — no fill query.
		if (dotMode) {
			items = [];
			legend = null;
			return;
		}
		if (usesParty && !selectedParty) return;
		const grains = grainsNeeded;
		// Capture every reactive value this query depends on *before* the untrack() below — untrack
		// only needs to cover the client.query(...) call/result, not these reads, and reading them
		// inside untrack would silently stop the effect from re-running when they change.
		const geo = displayGeojson;
		const et = selectedElectionType;
		const date = selectedDate;
		const mapInformation = selectedVisualMode;
		// Veränderung = the same query for this date and the comparison date, compared below: Hochburg
		// for one party's share, or the chosen metric's own mode.
		const metric = changeMetric;
		const serverMode: MapInformationMode = changing
			? (metric ?? 'Hochburg')
			: byPost
				? 'Hochburg'
				: (mapInformation as MapInformationMode);
		const compareDate = changing ? selectedCompareDate : null;
		if (changing && !compareDate) return;
		// Briefwahl = the same query for the postal votes and for the others.
		const post = byPost;
		const party = usesParty && !metric ? selectedParty : undefined;
		// Stimmensplitting needs both votetypes back, so no filter.
		const voteType = isBundestagOrLandtag && !splitting ? selectedVoteType : undefined;
		const oldVoteType = voteType && compareVoteType;

		// Scope each region-grain query to exactly the rs's currently rendered at that grain, so the
		// Wahlbeteiligung/Hochburg colour scale's min/max — and thus every colour on the map — is
		// recomputed from what's actually on screen whenever the map level changes or a click drills
		// into (or back out of) an area, instead of staying pinned to the statewide extremes for that
		// grain (see MapInformationParams.selectedRsList's doc comment). Wahlkreis/Wahlbezirk have no
		// rs-scoped view (see getMapInformation/getMapInformationPs) and stay unfiltered.
		const perGrain: { mode: MapMode; rsList: string[] | undefined }[] = [];
		for (const mode of grains) {
			// Stuttgart's Wahlbezirke are redrawn for every election, so a same-key comparison across
			// dates would be meaningless — left uncoloured in Veränderung.
			// Postal votes aren't counted per Wahlbezirk.
			if ((changing || post) && mode === 'Wahlbezirk') continue;
			if (mode === 'Wahlkreis' || mode === 'Wahlbezirk') {
				perGrain.push({ mode, rsList: undefined });
				continue;
			}
			const rsList = geo.features
				.filter((f) => f.properties?.__grain === mode)
				.map((f) => String(f.properties?.rs));
			if (rsList.length > 0) perGrain.push({ mode, rsList });
		}
		if (perGrain.length === 0) {
			items = [];
			return;
		}
		const drawnBezirke = new Set(
			geo.features
				.filter((f) => f.properties?.__grain === 'Wahlbezirk')
				.map((f) => String(f.properties?.rs))
		);

		// untrack: rumble's client.query(...) resolves with a reactive proxy, not plain data — reading
		// its properties calls Svelte's createSubscriber(), which (if effect tracking is active)
		// subscribes whatever reactive context is current to every future emission of this same query.
		// Under requestPolicy: 'cache-and-network', a *cache hit* resolves synchronously inside the
		// client.query(...) call itself (still inside this effect's tracked scope), and every call also
		// gets a second, later "network" emission — so without untracking both the call and the .then()
		// body, this effect ends up subscribed to its own query and re-triggers itself on that second
		// emission, which re-issues the query, which re-subscribes, forever: hits Svelte's
		// effect_update_depth_exceeded loop guard within a few round-trips. Same fix applied to the
		// parties/breakdown effects. One query per grain the mosaic actually renders — merged, with the
		// *finest* grain's legend winning (mirrors what the panel/hover card focus on).
		const fetchGrains = (d: string, vt = voteType, ballots?: 'urne' | 'brief') =>
			Promise.all(
				perGrain.map(({ mode, rsList }) =>
					client.query.regionData({
						__args: {
							electionType: et,
							date: d,
							mapMode: mode,
							mapInformation: serverMode,
							party,
							voteType: vt,
							rs: rsList,
							ballots
						},
						keyField: true,
						legend: {
							type: true,
							min: true,
							max: true,
							partyName: true,
							color: true,
							entries: { name: true, color: true }
						},
						items: {
							key: true,
							color: true,
							turnoutPercent: true,
							votePercent: true,
							partyName: true,
							families: true,
							notCompeting: true
						}
					})
				)
			);
		// A newer run (e.g. the restored focus of a shared link) may finish first; see the mosaic effect.
		let superseded = false;
		untrack(() =>
			Promise.all([
				fetchGrains(date, voteType, post ? 'brief' : undefined),
				compareDate
					? fetchGrains(compareDate, oldVoteType)
					: post
						? fetchGrains(date, voteType, 'urne')
						: null
			]).then(
				([results, before]) => {
					untrack(() => {
						if (superseded) return;
						// Wahlbezirke come for every city that has them; those not on the map must not
						// stretch its colour scale.
						let rawItems = results.flatMap((r, i) =>
							perGrain[i].mode === 'Wahlbezirk'
								? r.items.filter((item) => drawnBezirke.has(item.key))
								: r.items
						) as unknown as RegionItem[];
						const oldItems = before
							? new Map(
									(before.flatMap((r) => r.items) as unknown as RegionItem[]).map((i) => [i.key, i])
								)
							: null;
						if (oldItems && (metric === 'Stärkste Partei' || metric === '2. Stärkste Partei')) {
							// Winner change: pale party colour where the same party led both times; where it
							// changed hands, stripes of the old party (pale) and the new one (full); no colour
							// where either election is missing.
							items = rawItems.map((i) => {
								const old = oldItems.get(i.key);
								const was = old?.partyName;
								const same = !!old && isSameParty(old, i);
								const color = was == null || !i.color ? null : same ? paleColor(i.color) : i.color;
								const stripe: [string, string] | undefined =
									color && !same && old?.color ? [paleColor(old.color), color] : undefined;
								// partyColor keeps the full colour for the legend swatches.
								return { ...i, color, stripe, partyColor: i.color, notCompeting: color === null };
							});
							legend = results[results.length - 1]?.legend as unknown as typeof legend;
							return;
						}
						if (oldItems) {
							// Veränderung: votePercent becomes the change in points vs. the comparison date (of
							// turnout, or the party's share), in Briefwahl the lead over the Urne; areas missing (or
							// without the party) in either election get no comparison, not 0.
							const valueOf = (i: RegionItem | undefined) =>
								(metric === 'Wahlbeteiligung' ? i?.turnoutPercent : i?.votePercent) as
									number | null | undefined;
							rawItems = rawItems.map((i) => {
								const now = valueOf(i);
								const was = valueOf(oldItems.get(i.key));
								const diff = now == null || was == null ? null : now - was;
								return { ...i, votePercent: diff, notCompeting: diff === null };
							});
						}
						// Wahlbeteiligung/Hochburg colour by a continuous min-max scale, and each grain above was
						// queried (and thus scaled) separately server-side — a Gemeinde-grain 39.9 % can end up
						// *lighter* than a Kreis-grain 40.6 % right next to it on the map, because each was
						// coloured against its own grain's local range rather than one shared range for
						// everything actually visible. Recolour the merged set here, against one shared scale
						// built from every grain's raw values together, so two regions with a similar number
						// always render a similar shade regardless of which grain either one came from.
						if (mapInformation === 'Wahlbeteiligung') {
							const values = rawItems
								.map((i) => i.turnoutPercent as number | null | undefined)
								.filter((v): v is number => v != null);
							const scale = turnoutColorScale(values);
							items = rawItems.map((i) => ({
								...i,
								color: i.turnoutPercent == null ? null : (scale(i.turnoutPercent as number) ?? null)
							}));
							legend = values.length
								? { type: 'turnout', min: Math.min(...values), max: Math.max(...values) }
								: null;
						} else if (mapInformation === 'Hochburg') {
							const values = rawItems
								.map((i) => i.votePercent as number | null | undefined)
								.filter((v): v is number => v != null);
							const origColor =
								results
									.map((r) => (r.legend as { color?: string | null } | null)?.color)
									.find((c): c is string => !!c) ?? '#999999';
							const scale = partyColorScale(values, origColor);
							items = rawItems.map((i) => ({
								...i,
								color: i.votePercent == null ? null : (scale(i.votePercent as number) ?? null)
							}));
							legend = values.length
								? {
										type: 'party',
										partyName: party ?? '',
										color: origColor,
										min: Math.min(...values),
										max: Math.max(...values)
									}
								: null;
						} else if (
							mapInformation === 'Stimmensplitting' ||
							mapInformation === 'Veränderung' ||
							mapInformation === 'Briefwahl'
						) {
							// Same shared-scale recolouring as above; votePercent is a difference in points here
							// (Erst − Zweit, now − comparison date, or Brief − Urne).
							const values = rawItems
								.map((i) => i.votePercent as number | null | undefined)
								.filter((v): v is number => v != null);
							const scale = diffColorScale(values);
							const bound = Math.max(0, ...values.map(Math.abs));
							items = rawItems.map((i) => ({
								...i,
								color: i.votePercent == null ? null : (scale(i.votePercent as number) ?? null)
							}));
							legend = values.length
								? { type: 'diff', partyName: party ?? '', min: -bound, max: bound }
								: null;
						} else {
							// Stärkste/2. Stärkste Partei colour each region by a fixed per-party colour, not a
							// scale, so no cross-grain rescaling is needed here — the finest grain's legend
							// still wins, matching what the panel/hover card focus on.
							items = rawItems;
							legend = results[results.length - 1]?.legend as unknown as typeof legend;
						}
					});
				},
				() => {
					// No colours rather than those of the previous election or mode.
					if (superseded) return;
					items = [];
					legend = null;
				}
			)
		);
		return () => {
			superseded = true;
		};
	});

	// ---- Full per-party breakdowns (left panel + hover card) -----------------------------------
	//
	// Fetched once per (scope's children, election, date, voteType) — not per hover — and merged into
	// a cache keyed by rs/districtId/station-slug (matching `keyProperty`). A region's own row lands in
	// the cache the moment it's shown as a *child* of its parent scope, so by the time the user drills
	// into it, its row is already there — no extra round trip. See the plan file's "client-side cache"
	// section for the full rationale.

	const breakdownCache = new SvelteMap<string, RegionBreakdown>();
	/** The "other side" of the three difference modes, compared against `breakdownCache`: Zweitstimme
	 * breakdowns in Stimmensplitting (where `breakdownCache` holds the Erststimme), the comparison
	 * date's in Veränderung, the Urne's in Briefwahl (`breakdownCache`: the Brief's). Empty in every other mode. */
	const secondCache = new SvelteMap<string, RegionBreakdown>();
	let lastBreakdownContext = '';

	$effect(() => {
		const grains = grainsNeeded;
		const et = selectedElectionType;
		const date = selectedDate;
		const split = splitting;
		const compareDate = changing ? selectedCompareDate : '';
		const post = byPost;
		const oldVt = isBundestagOrLandtag ? compareVoteType : undefined;
		const vt = split ? '0' : isBundestagOrLandtag ? selectedVoteType : undefined;
		const geo = displayGeojson;
		const foc = focused;
		if (!date || !et) return;

		const context = `${et}|${date}|${vt ?? ''}|${split}|${compareDate}|${post}`;
		if (context !== lastBreakdownContext) {
			breakdownCache.clear();
			secondCache.clear();
			lastBreakdownContext = context;
		}

		// One fetch per grain the mosaic actually renders, each scoped to exactly the rs's shown at
		// that grain — plus each such node's own rs where it's `focused` (deliberately excluded from
		// its own sibling layer, see the geometry effect above, but still needed for the panel).
		// Wahlkreis/Wahlbezirk are always fetched unfiltered server-side regardless of rsList (see
		// getRegionBreakdowns) and Wahlkreis features aren't tagged with `__grain` at all (that branch
		// bypasses the mosaic entirely), so neither needs one computed here.
		const perGrain: { mode: MapMode; rsList: string[] | undefined }[] = [];
		for (const mode of grains) {
			if (mode === 'Wahlkreis' || mode === 'Wahlbezirk') {
				perGrain.push({ mode, rsList: undefined });
				continue;
			}
			const rsSet = new Set(
				geo.features
					.filter((f) => f.properties?.__grain === mode)
					.map((f) => String(f.properties?.rs))
			);
			// Every expanded node's own rs is deliberately excluded from its own sibling layer (see the
			// geometry effect above) but its data is still needed — for its own panel visit, and for the
			// Land-wide sum, which needs *all four* Regierungsbezirke regardless of which is focused.
			for (const n of expanded) if (n.level === mode && n.rs !== null) rsSet.add(String(n.rs));
			if (foc.level === mode && foc.rs !== null) rsSet.add(String(foc.rs));
			if (rsSet.size > 0) perGrain.push({ mode, rsList: [...rsSet] });
		}
		// The panel's region can be of a grain that isn't drawn at all: coarser than the Ebene, or any in
		// the Wahlkreis view.
		const focusedGrain = foc.level;
		if (focusedGrain !== 'Land' && !perGrain.some((p) => p.mode === focusedGrain))
			perGrain.push({ mode: focusedGrain, rsList: [String(foc.rs)] });
		// The Land panel sums all four Regierungsbezirke (see `landBreakdown`) — fetch them even when
		// the map doesn't render that grain (flat Kreis/Gemeinde view, Wahlkreis view), or the panel
		// goes empty once a vote-type/date change clears the cache.
		if (foc.level === 'Land' && allRbRs.length > 0) {
			const rb = perGrain.find((p) => p.mode === 'Regierungsbezirk');
			const rbList = allRbRs.map(String);

			if (rb) rb.rsList = [...new Set([...(rb.rsList ?? []), ...rbList])];
			else perGrain.push({ mode: 'Regierungsbezirk', rsList: rbList });
		}
		// Punkte scatters dots per Gemeinde across the whole scope, whatever grain is drawn.
		const dotRs = dotScopeRs;
		if (dotRs.length > 0) {
			const gem = perGrain.find((p) => p.mode === 'Gemeinde');
			const list = dotRs.map(String);

			if (gem) gem.rsList = [...new Set([...(gem.rsList ?? []), ...list])];
			else perGrain.push({ mode: 'Gemeinde', rsList: list });
		}
		if (perGrain.length === 0) return;

		const fetchInto = (
			cache: SvelteMap<string, RegionBreakdown>,
			d: string,
			voteType: typeof vt,
			grainsToFetch = perGrain,
			ballots?: 'urne' | 'brief'
		) =>
			Promise.all(
				grainsToFetch.map(({ mode, rsList }) =>
					client.query.regionBreakdowns({
						__args: { electionType: et, date: d, mapMode: mode, rs: rsList, voteType, ballots },
						key: true,
						turnout: true,
						eligible: true,
						seatTotal: true,
						postalElsewhere: true,
						stations: true,
						stationsMissing: true,
						rows: {
							partyName: true,
							families: true,
							color: true,
							votePercent: true,
							voteCount: true,
							seats: true,
							candidate: true
						}
					})
				)
			).then((results) => {
				untrack(() => {
					// A late answer for the election, date or Stimme shown before.
					if (context !== lastBreakdownContext) return;
					for (const list of results)
						for (const b of list as unknown as RegionBreakdown[]) cache.set(b.key, b);
				});
			});
		untrack(() => {
			fetchInto(breakdownCache, date, vt, perGrain, post ? 'brief' : undefined);
			if (post) fetchInto(secondCache, date, vt, perGrain, 'urne');
			if (split) fetchInto(secondCache, date, '1');
			// Wahlbezirke aren't comparable across dates (see the map-colour effect), so no compare data.
			if (compareDate)
				fetchInto(
					secondCache,
					compareDate,
					oldVt,
					perGrain.filter((p) => p.mode !== 'Wahlbezirk')
				);
		});
	});

	function landSum(cache: SvelteMap<string, RegionBreakdown>) {
		if (focused.level !== 'Land') return null;
		// All four Regierungsbezirke, not just whichever `scopedGeojson` currently renders whole — some
		// may be excluded from that layer because they're independently expanded elsewhere in the
		// mosaic, but the Land-wide sum still needs every one of them (see the breakdown-fetch effect
		// above, which fetches each expanded node's own rs regardless of focus for exactly this).
		const rows = allRbRs
			.map((rs) => cache.get(String(rs)))
			.filter((b): b is RegionBreakdown => !!b);
		return rows.length ? sumBreakdowns(rows) : null;
	}
	const landBreakdown = $derived(landSum(breakdownCache));

	// ---- Punkte (dot density) -------------------------------------------------------------------

	/** Gemeinden whose votes become dots: all of them inside the focused area (the whole Land for
	 * Land focus, flat views and the Wahlkreis view), or just the focused Gemeinde. */
	const dotScopeRs = $derived.by((): number[] => {
		if (!dotMode || !allGemeindeRs) return [];
		const f = focused;
		if (f.rs !== null && !wahlkreisActive && (f.level === 'Gemeinde' || f.level === 'Wahlbezirk'))
			return [f.rs];
		const prefix =
			f.rs === null || wahlkreisActive
				? ''
				: rsPrefix(f.rs, f.level === 'Regierungsbezirk' ? 2 : 4);
		return allGemeindeRs.filter(
			(rs) => !NO_ELECTION_RS.has(rs) && rsPrefix(rs, 4).startsWith(prefix)
		);
	});
	/** Dots for every Gemeinde in scope (or, once one is drilled into, its drawn Wahlbezirke),
	 * one per `perDot` votes; `perDot` is picked from the total so the map shows ~20–50k dots. */
	const dotData = $derived.by(() => {
		if (!dotMode || !gemeindeFeatures) return null;
		const wbFeatures = displayGeojson.features.filter(
			(f) => f.properties?.__grain === 'Wahlbezirk'
		);
		const drawnAsBezirke = new Set(wbFeatures.map(gemeindeOf));
		const places = [
			...dotScopeRs
				.filter((rs) => !drawnAsBezirke.has(rs))
				.map((rs) => ({ key: String(rs), feature: gemeindeFeatures!.get(rs) })),
			...wbFeatures.map((f) => ({ key: String(f.properties?.rs), feature: f }))
		];
		const areas: DotArea[] = places.flatMap(({ key, feature }) => {
			const b = breakdownCache.get(key);
			if (!b || !feature) return [];
			const parties = b.rows
				.filter((r) => r.partyName && (r.voteCount ?? 0) > 0)
				.map((r) => ({ name: r.partyName!, color: r.color ?? '#cfc8ba', votes: r.voteCount! }));
			return [{ key, feature: feature as DotArea['feature'], parties }];
		});
		const totals = new Map<string, { color: string; votes: number }>();
		for (const a of areas)
			for (const p of a.parties) {
				const t = totals.get(p.name) ?? { color: p.color, votes: 0 };
				t.votes += p.votes;
				totals.set(p.name, t);
			}
		const total = [...totals.values()].reduce((s, t) => s + t.votes, 0);
		if (total === 0) return null;
		const perDot = niceDotValue(total);
		const entries = [...totals]
			.sort((a, b) => b[1].votes - a[1].votes)
			.slice(0, 8)
			.map(([name, t]) => ({ name, color: t.color }));
		return { dots: makeDots(areas, perDot), perDot, entries };
	});

	const panelKey = $derived(
		focused.level === 'Wahlbezirk' ? (focused.stationKey ?? '') : String(focused.rs)
	);

	const panelBreakdown = $derived(
		panelWk
			? breakdownCache.get(panelWk.ref)
			: focused.rs === null
				? landBreakdown
				: breakdownCache.get(panelKey)
	);

	// ---- Bundestag/Landtag mandates per Wahlkreis (official, see server/map/mandates.ts) ----------
	type Mandates = {
		direct: { name: string | null; party: string; percent: number | null; seat: boolean } | null;
		list: { name: string; party: string; listPlace: number | null }[];
		/** The Gemeinden (rs) the Wahlkreis covers. */
		rs: string[];
		/** Wahlbezirke in it of Gemeinden spanning several Wahlkreise ("001-01"). */
		bezirke: string[];
	};
	let mandatesByWk = $state<Record<string, Mandates>>({});
	$effect(() => {
		const date = selectedDate;
		const electionType = selectedElectionType;
		mandatesByWk = {};
		if (!isBundestagOrLandtag || !date) return;
		let stale = false;
		// untrack: see the note on the breakdown effect (rumble results are reactive proxies).
		untrack(() =>
			client.query
				.wahlkreisMandates({
					__args: { date, electionType },
					districtId: true,
					direct: { name: true, party: true, percent: true, seat: true },
					list: { name: true, party: true, listPlace: true },
					rs: true,
					bezirke: true
				})
				.then((rows) =>
					untrack(() => {
						if (stale) return;
						mandatesByWk = Object.fromEntries(
							(rows as unknown as (Mandates & { districtId: string })[]).map((r) => [
								r.districtId,
								{
									direct: r.direct,
									list: r.list,
									rs: r.rs,
									bezirke: r.bezirke
								}
							])
						);
					})
				)
		);
		return () => {
			stale = true;
		};
	});
	/** A party's colour from the panel's rows ("Die Linke" in the Bundeswahlleiterin's data vs. our
	 * family name "DIE LINKE"). */
	function partyColor(party: string): string | null {
		const p = party.toLowerCase();
		return panelBreakdown?.rows.find((r) => r.partyName?.toLowerCase() === p)?.color ?? null;
	}
	/** The Wahlkreise whose members the panel shows: the focused Wahlkreis, or those of the focused
	 * Gemeinde (several for Stuttgart, Mannheim, …) or Wahlbezirk. */
	const mandateWks = $derived.by((): string[] => {
		if (panelWk) return [panelWk.ref];
		const f = focused;
		const byRs = (wk: string) => f.rs !== null && mandatesByWk[wk].rs.includes(String(f.rs));
		const byBezirk = (wk: string) =>
			!!f.stationKey && mandatesByWk[wk].bezirke.includes(f.stationKey);
		// A Wahlbezirk of a Gemeinde in a single Wahlkreis is listed by its Gemeinde only.
		const inWk =
			f.level === 'Wahlbezirk'
				? Object.keys(mandatesByWk).some(byBezirk)
					? byBezirk
					: byRs
				: f.level === 'Gemeinde'
					? byRs
					: null;
		return inWk
			? Object.keys(mandatesByWk)
					.filter(inWk)
					.sort((a, b) => Number(a) - Number(b))
			: [];
	});
	const mandateGroups = $derived.by((): PeopleGroup[] => {
		// Landtag until 2021: Erst-/Zweitmandate — Zweitmandate also went to Wahlkreis candidates (no
		// party lists). Since 2026 it has Landeslisten, and its mandates read like the Bundestag's.
		const landtag = selectedElectionType === 3 && !hasTwoVotes;
		const groups: PeopleGroup[] = [];
		for (const wk of mandateWks) {
			const m_ = mandatesByWk[wk];
			if (m_) groups.push(...mandateGroupsOf(m_, landtag, panelWk ? null : wk));
		}
		// Credit the source under the last group (Bundestag: Datenlizenz Deutschland – Namensnennung).
		const last = groups[groups.length - 1];
		const source = landtag
			? m.map_mandate_source_landtag()
			: selectedElectionType === 3
				? m.map_mandate_source_statistik_bw()
				: m.map_mandate_source();
		if (last) last.note = [last.note, source].filter(Boolean).join('\n');
		return groups;
	});
	/** `wk`: set in a Gemeinde's panel, where the titles name the Wahlkreis. */
	function mandateGroupsOf(m_: Mandates, landtag: boolean, wk: string | null): PeopleGroup[] {
		const titled = (title: string) => (wk ? m.map_mandate_title_wk({ title, nr: wk }) : title);
		const groups: PeopleGroup[] = [];
		const d = m_.direct;
		if (d)
			groups.push({
				title: titled(
					landtag
						? m.map_mandate_first()
						: d.seat
							? m.map_mandate_direct()
							: m.map_mandate_winner_no_seat()
				),
				people: [
					{
						name: d.name ?? d.party,
						detail: d.percent === null ? d.party : `${d.party} · ${fmtPct(d.percent)}`,
						color: partyColor(d.party)
					}
				],
				note: d.seat ? null : m.map_mandate_no_seat_note({ party: d.party })
			});
		if (m_.list.length > 0)
			groups.push({
				title: titled(landtag ? m.map_mandate_second() : m.map_mandate_list()),
				people: m_.list.map((l) => ({
					name: l.name,
					detail:
						l.listPlace === null
							? l.party
							: m.map_mandate_list_place({ party: l.party, place: l.listPlace }),
					color: partyColor(l.party)
				}))
			});
		return groups;
	}

	const panelSecond = $derived(
		!splitting && !changing && !byPost
			? undefined
			: panelWk
				? secondCache.get(panelWk.ref)
				: focused.rs === null
					? landSum(secondCache)
					: secondCache.get(panelKey)
	);

	/** One party's share in `a` and `b` (Erst/Zweit, now/comparison date, or Brief/Urne) and a − b — null when
	 * either side lacks it (no direct candidate, didn't run, area missing, or not loaded yet). */
	function pairOf(a: RegionBreakdown | null | undefined, b: RegionBreakdown | null | undefined) {
		if (selectedParty === 'Wahlbeteiligung') {
			if (a?.turnout == null || b?.turnout == null) return null;
			const color = 'var(--map-ink-muted)';
			return {
				a: a.turnout,
				b: b.turnout,
				diff: a.turnout - b.turnout,
				color,
				aVotes: votersOf(a),
				bVotes: votersOf(b)
			};
		}
		const rowA = partyRow(a, selectedParty, selectedFamily);
		const rowB = partyRow(b, selectedParty, selectedFamily);
		if (rowA?.votePercent == null || rowB?.votePercent == null) return null;
		return {
			a: rowA.votePercent,
			b: rowB.votePercent,
			diff: rowA.votePercent - rowB.votePercent,
			color: rowA.color,
			aVotes: rowA.voteCount,
			bVotes: rowB.voteCount
		};
	}
	/** The pair as two bar rows (party colour), shared by hover card and panel: Erst then Zweit, or
	 * chronologically (comparison year, then this year), or Urne then Brief. */
	function pairRows(s: NonNullable<ReturnType<typeof pairOf>>, absolute = false) {
		const rows = changing
			? [
					{ key: 'b', name: compareYear, v: s.b, votes: s.bVotes },
					{ key: 'a', name: selectedDate.slice(0, 4), v: s.a, votes: s.aVotes }
				]
			: byPost
				? [
						{ key: 'b', name: m.wahlbezirke_urne(), v: s.b, votes: s.bVotes },
						{ key: 'a', name: m.wahlbezirke_brief(), v: s.a, votes: s.aVotes }
					]
				: [
						{ key: 'a', name: m.map_erststimme(), v: s.a, votes: s.aVotes },
						{ key: 'b', name: m.map_zweitstimme(), v: s.b, votes: s.bVotes }
					];
		return rows.map(({ v, votes, ...r }) => ({
			...r,
			color: s.color,
			pct: absolute ? fmtNum(votes) : fmtPct(v),
			widthPercent: barWidth(v)
		}));
	}

	// Collapses the "Sonstige" (others) expansion whenever the panel starts showing a different region.
	let sonstigeExpanded = $state(false);
	$effect(() => {
		void panelKey;
		sonstigeExpanded = false;
	});

	// ---- Candidates of one list ---------------------------------------------------------------
	// Gemeinderats-/Kreistagswahl in one Gemeinde or Stuttgart Wahlbezirk: clicking a party row lists
	// that list's candidates with their votes there (server/map/queries.ts `getCandidateResults`).

	type Candidate = { name: string; votes: number; elected: boolean };
	const candidatesAvailable = $derived(
		(selectedElectionType === GEMEINDERATSWAHL_TYPE ||
			selectedElectionType === KREISTAGSWAHL_TYPE) &&
			!panelWk &&
			!splitting &&
			!byPost &&
			(focused.level === 'Gemeinde' || focused.level === 'Wahlbezirk')
	);
	let candidateParty = $state<string | null>(null);
	/** null while loading. */
	let candidates = $state<Candidate[] | null>(null);
	$effect(() => {
		void panelKey;
		void selectedDate;
		void selectedElectionType;
		candidateParty = null;
	});
	$effect(() => {
		const party = candidateParty;
		const rs = focused.rs;
		const station = focused.level === 'Wahlbezirk' ? focused.stationKey : undefined;
		const args = { electionType: selectedElectionType, date: selectedDate, party: party ?? '' };
		candidates = null;
		if (!party || rs === null) return;
		let stale = false;
		// untrack: see the note on the breakdown effect (rumble results are reactive proxies).
		untrack(() =>
			client.query
				.candidateResults({
					__args: { ...args, rs: String(rs), station },
					name: true,
					votes: true,
					elected: true
				})
				.then((rows) =>
					untrack(() => {
						if (!stale)
							candidates = (rows as unknown as Candidate[]).map((c) => ({
								name: c.name,
								votes: c.votes,
								elected: c.elected
							}));
					})
				)
		);
		return () => {
			stale = true;
		};
	});

	// ---- Hover ----------------------------------------------------------------------------------

	let hoveredProps = $state<Record<string, unknown> | undefined>(undefined);
	let hoverPoint = $state<{ x: number; y: number } | null>(null);
	function handleFeatureHover(
		_item: RegionItem | undefined,
		point?: { x: number; y: number },
		properties?: Record<string, unknown>
	) {
		hoveredProps = properties;
		hoverPoint = point ?? null;
	}
	const hoveredKey = $derived(hoveredProps ? String(hoveredProps[keyProperty]) : null);
	const hoverBreakdown = $derived(hoveredKey ? breakdownCache.get(hoveredKey) : undefined);

	// The hovered feature carries its own `__grain` (tagged when the mosaic was built) — using that
	// instead of `displayLevel` matters now that siblings at other grains are hoverable too (e.g.
	// hovering one of the other three Regierungsbezirke while `displayLevel` is 'Kreis').
	const hoveredGrain = $derived(
		!wahlkreisActive && hoveredProps
			? ((hoveredProps.__grain as MapLevel | undefined) ?? null)
			: null
	);

	const hoverData = $derived.by(() => {
		if (!hoveredProps) return null;
		const hoveredRs = keyProperty === 'rs' ? Number(hoveredProps.rs) : null;
		// Gemeindefreie Gebiete (Gutsbezirk Münsingen, Rheinau/Rhinau — see NO_ELECTION_RS's doc
		// comment) have no Gemeinderat/Bürgermeister and so never have a breakdown row at all; say so
		// explicitly instead of silently showing no hover card, which otherwise looks indistinguishable
		// from breakdown data just not having loaded yet.
		if (hoveredRs !== null && NO_ELECTION_RS.has(hoveredRs)) {
			return {
				name: String(hoveredProps.label ?? hoveredProps.name ?? ''),
				level: hoveredGrain ? levelSingular(hoveredGrain) : '',
				turnoutLabel: m.map_info_wahlbeteiligung(),
				turnoutValue: '–',
				rows: [],
				hint: m.map_hover_keine_wahl()
			};
		}
		// Kreisfreie Städte have no Landkreis and so never hold a Kreistagswahl of their own — say so
		// explicitly rather than showing the more generic "no data" hint below.
		if (
			selectedElectionType === KREISTAGSWAHL_TYPE &&
			hoveredRs !== null &&
			KREISFREIE_STADT_RS.has(hoveredRs)
		) {
			return {
				name: String(hoveredProps.label ?? hoveredProps.name ?? ''),
				level: hoveredGrain ? levelSingular(hoveredGrain) : '',
				turnoutLabel: m.map_info_wahlbeteiligung(),
				turnoutValue: '–',
				rows: [],
				hint: m.map_hover_keine_kreistagswahl()
			};
		}
		// Anything else rendered but lacking a breakdown genuinely has no data for this election — e.g. a
		// Gemeinde outside the Verband Region Stuttgart during a Regionalwahl (though the geometry above
		// already hides most of those — see `eligibleGemeindeRs` — this still covers whatever grain isn't
		// filtered, like a whole-state Kreis/Regierungsbezirk view). Breakdown data is fetched per grain
		// up front, not per hover, so this isn't a "hasn't loaded yet" false positive in practice.
		if (!hoverBreakdown) {
			return {
				name: String(hoveredProps.label ?? hoveredProps.name ?? hoveredProps.AWBEZ_T ?? ''),
				level: hoveredGrain ? levelSingular(hoveredGrain) : '',
				turnoutLabel: m.map_info_wahlbeteiligung(),
				turnoutValue: '–',
				rows: [],
				hint: m.map_hover_keine_daten()
			};
		}
		const grain = hoveredGrain;
		const canDrillFurther =
			grain !== null && grain !== 'Wahlbezirk' && hoveredRs !== null && hasKids(grain, hoveredRs);
		// The rows shown adapt to what's actually being coloured by: a top-5 party breakdown isn't
		// relevant in Wahlbeteiligung mode (turnout is already the headline stat below), and in
		// Hochburg mode the one party being visualised is what matters, not the overall ranking.
		const rows =
			selectedVisualMode === 'Hochburg'
				? toSingleRow(partyRow(hoverBreakdown, selectedParty, selectedFamily), absoluteValues)
				: selectedVisualMode === 'Wahlbeteiligung'
					? []
					: toRows(hoverBreakdown, 5, absoluteValues);
		const wkDirect = wahlkreisActive ? mandatesByWk[String(hoveredProps.ref)]?.direct : null;
		const drillHint = wahlkreisActive
			? wkDirect?.name
				? selectedElectionType === 3 && !hasTwoVotes
					? m.map_mandate_hover_first({ name: wkDirect.name, party: wkDirect.party })
					: wkDirect.seat
						? m.map_mandate_hover({ name: wkDirect.name, party: wkDirect.party })
						: m.map_mandate_hover_no_seat({ name: wkDirect.name, party: wkDirect.party })
				: ''
			: canDrillFurther
				? m.map_hover_click_opens({ level: levelPlural(childLevel(grain!)!) })
				: m.map_hover_tiefste_ebene();
		const name = String(hoveredProps.label ?? hoveredProps.name ?? hoveredProps.AWBEZ_T ?? '');
		const level = wahlkreisActive ? m.map_mode_wahlkreis() : grain ? levelSingular(grain) : '';
		// "Stimmen" setting: voters instead of the turnout share.
		const turnoutLabel = absoluteValues ? m.map_stat_waehlende() : m.map_info_wahlbeteiligung();
		const turnoutValue = absoluteValues
			? fmtNum(votersOf(hoverBreakdown))
			: fmtPct(hoverBreakdown.turnout);
		const changeLabel = m.map_change_label({ party: selectedPartyLabel, year: compareYear });
		const noPairHint = splitting
			? m.map_split_no_candidate()
			: byPost
				? grain === 'Wahlbezirk'
					? m.map_post_no_compare_wb()
					: m.map_post_no_compare()
				: grain === 'Wahlbezirk'
					? m.map_change_no_compare_wb()
					: m.map_change_no_compare();
		if (changeMetric === 'Stärkste Partei' || changeMetric === '2. Stärkste Partei') {
			// Winner change: "gewechselt"/"gleich" plus who led then and now.
			const rank = changeMetric === 'Stärkste Partei' ? 0 : 1;
			const was = rankedRow(secondCache.get(hoveredKey!), rank);
			const now = rankedRow(hoverBreakdown, rank);
			const rows =
				was && now
					? [
							{ key: 'b', year: compareYear, r: was },
							{ key: 'a', year: selectedDate.slice(0, 4), r: now }
						].map(({ key, year, r }) => ({
							key,
							color: r.color,
							name: `${year} · ${r.partyName ?? ''}`,
							pct: absoluteValues ? fmtNum(r.voteCount) : fmtPct(r.votePercent),
							widthPercent: barWidth(r.votePercent ?? 0)
						}))
					: [];
			return {
				name,
				level,
				turnoutLabel,
				turnoutValue,
				metric: {
					label: changeLabel,
					value:
						!was || !now
							? '–'
							: isSameParty(was, now)
								? m.map_change_same()
								: m.map_change_flipped()
				},
				rows,
				hint: rows.length ? drillHint : noPairHint
			};
		}
		if (splitting || changing || byPost) {
			// The difference in points as the mode row; rows show both shares.
			const s = pairOf(hoverBreakdown, secondCache.get(hoveredKey!));
			return {
				name,
				level,
				turnoutLabel,
				turnoutValue,
				metric: {
					label: splitting
						? m.map_hover_split_metric({ party: selectedParty })
						: byPost
							? m.map_post_label({ party: selectedParty })
							: changeLabel,
					value: !s
						? '–'
						: // Fewer people vote by post: only shares compare.
							absoluteValues && !byPost
							? fmtVoteDiff(s.aVotes == null || s.bVotes == null ? null : s.aVotes - s.bVotes)
							: fmtDiff(s.diff)
				},
				rows: s ? pairRows(s, absoluteValues) : [],
				hint: s ? drillHint : noPairHint
			};
		}
		return {
			name,
			level,
			turnoutLabel,
			turnoutValue,
			metric:
				selectedVisualMode === 'Wahlbeteiligung'
					? { label: m.map_info_wahlbeteiligung(), value: fmtPct(hoverBreakdown.turnout) }
					: selectedVisualMode === 'Hochburg'
						? {
								label: selectedParty,
								value: fmtPct(partyRow(hoverBreakdown, selectedParty, selectedFamily)?.votePercent)
							}
						: null,
			rows,
			hint: drillHint
		};
	});

	// ---- Left panel -------------------------------------------------------------------------------

	const panelCode = $derived(
		focused.level === 'Land'
			? 'BW'
			: focused.level === 'Wahlbezirk'
				? (focused.stationKey ?? '')
				: String(focused.rs)
	);

	const panelSub = $derived(
		(panelParentEntry ? panelParentEntry.name + ' · ' : '') + electionLabelText
	);
	const panelSplit = $derived(splitting ? pairOf(panelBreakdown, panelSecond) : null);
	const rowsHeadingLeft = $derived(
		// Always name the Stimme when there are two, so the panel can't be misread.
		splitting
			? m.map_split_diff_label({ party: selectedParty })
			: !hasTwoVotes
				? m.map_rows_heading_stimmenanteile()
				: selectedVoteType === '0'
					? m.map_erststimmen()
					: `${m.map_zweitstimmen()} · ${m.map_rows_heading_landeslisten()}`
	);
	/** Extra heading info next to the Anteil/Stimmen switch (which itself names the value column). */
	const rowsHeadingRight = $derived(
		splitting
			? panelSplit
				? absoluteValues
					? fmtVoteDiff(
							panelSplit.aVotes == null || panelSplit.bVotes == null
								? null
								: panelSplit.aVotes - panelSplit.bVotes
						)
					: fmtDiff(panelSplit.diff)
				: m.map_split_no_candidate()
			: changing
				? m.map_change_label_short({ year: compareYear })
				: byPost
					? m.map_post_label_short()
					: panelBreakdown?.seatTotal != null
						? m.map_stat_sitze()
						: ''
	);
	// Empty = no third stat (a leaf has no sub-areas to count).
	const panelUnitLabel = $derived(
		panelBreakdown?.seatTotal != null
			? m.map_stat_sitze()
			: panelWk
				? m.map_mode_wahlkreis()
				: leaf
					? ''
					: displayLevel === 'Regierungsbezirk'
						? m.map_unit_bezirke()
						: levelPlural(displayLevel)
	);
	const panelUnitValue = $derived(
		panelBreakdown?.seatTotal != null
			? String(panelBreakdown.seatTotal)
			: panelWk
				? panelWk.ref
				: String(scopedGeojson.features.length)
	);
	const PANEL_TOP_N = 9;
	/** Veränderung: "old → new" under the name, the change in points as the value, and both years as
	 * bars on one scale (`scaleMax` = 100 %) so their lengths compare directly. Briefwahl: the same with
	 * Urne → Brief. */
	function withChange(
		row: PanelRow,
		now: number | null | undefined,
		old: number | null | undefined,
		scaleMax: number,
		/** Vote counts (now, then) for the "Stimmen" setting. */
		votes: [number | null | undefined, number | null | undefined] = [null, null]
	): PanelRow {
		if (!changing && !byPost) return row;
		const width = (v: number) => barWidth((v / scaleMax) * 100);
		const [nowVotes, oldVotes] = votes;
		return {
			...row,
			secondary: absoluteValues
				? `${fmtNum(oldVotes)} → ${fmtNum(nowVotes)}`
				: `${fmtPct(old)} → ${fmtPct(now)}`,
			pct:
				absoluteValues && !byPost
					? nowVotes == null || oldVotes == null
						? '–'
						: fmtVoteDiff(nowVotes - oldVotes)
					: now == null || old == null
						? '–'
						: fmtDiff(now - old),
			widthPercent: now == null ? row.widthPercent : width(now),
			oldWidthPercent: old == null ? null : width(old)
		};
	}
	/** Largest party share in either year — the shared bar scale for Veränderung's panel rows. */
	const changeScaleMax = $derived(
		Math.max(
			0.0001,
			...[...(panelBreakdown?.rows ?? []), ...(panelSecond?.rows ?? [])].map(
				(r) => r.votePercent ?? 0
			)
		)
	);

	function toPanelRow(r: ReturnType<typeof toRows>[number]): PanelRow {
		const open = candidatesAvailable && candidateParty === r.key;
		const row = {
			key: r.key,
			color: r.color,
			primary: r.name,
			secondary: null,
			pct: r.pct,
			seats: r.seats,
			widthPercent: r.widthPercent,
			...(candidatesAvailable && r.key !== 'unknown'
				? {
						onSelect: () => (candidateParty = open ? null : r.key),
						expanded: open,
						candidates: open
							? (candidates?.map((c) => ({ ...c, votes: fmtNum(c.votes) })) ?? null)
							: null
					}
				: {})
		};
		const now = panelBreakdown?.rows.find((x) => x.partyName === r.key);
		const old = sumRows(now ? counterparts(panelSecond, now) : []);
		return withChange(row, now?.votePercent, old.votePercent, changeScaleMax, [
			now?.voteCount,
			old.voteCount
		]);
	}
	/** Veränderung: turnout old → new as the first panel row. */
	const turnoutChangeRow = $derived.by((): PanelRow[] => {
		const now = panelBreakdown?.turnout;
		const before = panelSecond?.turnout;
		if (!changing || now == null) return [];
		const row = {
			key: 'turnout',
			color: 'var(--map-ink-muted)',
			primary: m.map_info_wahlbeteiligung(),
			pct: fmtPct(now),
			widthPercent: Math.min(100, now)
		};
		return [withChange(row, now, before, 100, [votersOf(panelBreakdown), votersOf(panelSecond)])];
	});
	/** Parties beyond the top 9, collapsed into one summed "Sonstige" row by default — clicking it
	 * expands to the individual result of every remaining party (and back). Percent shares within one
	 * breakdown already share the same denominator, so summing them (unlike combining across regions —
	 * see `sumBreakdowns`) is exact, not an approximation. */
	const panelRows = $derived.by((): PanelRow[] => [...turnoutChangeRow, ...partyPanelRows]);
	const partyPanelRows = $derived.by((): PanelRow[] => {
		if (splitting)
			return panelSplit
				? pairRows(panelSplit, absoluteValues).map((r) => ({ ...r, primary: r.name, seats: null }))
				: [];
		// A "Sonstige" row only pays off when it groups at least two parties — with just one more
		// party than the top 9, list it as the 10th row instead.
		if (!panelBreakdown || panelBreakdown.rows.length <= PANEL_TOP_N + 1)
			return toRows(panelBreakdown, null, absoluteValues).map(toPanelRow);

		const topRows = toRows(panelBreakdown, PANEL_TOP_N, absoluteValues).map(toPanelRow);
		if (sonstigeExpanded) {
			const restRows = toRows(panelBreakdown, null, absoluteValues)
				.slice(PANEL_TOP_N)
				.map(toPanelRow);
			return [
				...topRows,
				...restRows,
				{
					key: 'sonstige-collapse',
					color: null,
					primary: m.map_panel_sonstige_collapse(),
					pct: '',
					seats: null,
					widthPercent: 0,
					onToggle: () => (sonstigeExpanded = false)
				}
			];
		}

		const restRaw = panelBreakdown.rows.slice(PANEL_TOP_N);
		const pct = restRaw.reduce((sum, r) => sum + (r.votePercent ?? 0), 0);
		const seatsSum = restRaw.reduce((sum, r) => sum + (r.seats ?? 0), 0);
		const hasSeats = restRaw.some((r) => r.seats != null);
		const max = Math.max(...panelBreakdown.rows.map((r) => r.votePercent ?? 0), 0.0001);
		// Veränderung: the same parties' earlier shares, summed (parties that didn't run then count 0).
		const old = sumRows([...new Set(restRaw.flatMap((r) => counterparts(panelSecond, r)))]);
		const votes = restRaw.reduce((sum, r) => sum + (r.voteCount ?? 0), 0);
		return [
			...topRows,
			withChange(
				{
					key: 'sonstige',
					color: '#cfc8ba',
					primary: m.map_panel_sonstige(),
					pct: absoluteValues ? fmtNum(votes) : fmtPct(pct),
					seats: hasSeats ? String(seatsSum) : null,
					widthPercent: barWidth((pct / max) * 100),
					onToggle: () => (sonstigeExpanded = true)
				},
				pct,
				panelSecond ? (old.votePercent ?? 0) : null,
				changeScaleMax,
				[votes, panelSecond ? (old.voteCount ?? 0) : null]
			)
		];
	});
	/** "Some Gemeinden below this area have no results" — only for aggregate scopes (Land /
	 * Regierungsbezirk / Kreis), where a gap silently shrinks the totals. Skipped for Regionalwahl
	 * (only Region Stuttgart votes, so "no data" is expected elsewhere) and for Wahlkreise (no
	 * Gemeinde→Wahlkreis mapping on the client). */
	const missingNote = $derived.by(() => {
		const withData = gemeindenWithData;
		if (!withData || !allGemeindeRs || panelWk) return null;
		if (selectedElectionType === REGIONALWAHL_TYPE) return null;
		const lvl = focused.level;
		if (lvl !== 'Land' && lvl !== 'Regierungsbezirk' && lvl !== 'Kreis') return null;
		const prefix = lvl === 'Land' ? '' : rsPrefix(focused.rs!, lvl === 'Regierungsbezirk' ? 2 : 4);
		const expected = allGemeindeRs.filter(
			(rs) =>
				rsPrefix(rs, 4).startsWith(prefix) &&
				!NO_ELECTION_RS.has(rs) &&
				// Kreisfreie Städte never hold a Kreistagswahl (see KREISTAGSWAHL_TYPE).
				!(selectedElectionType === KREISTAGSWAHL_TYPE && KREISFREIE_STADT_RS.has(rs))
		);
		const missing = expected.filter((rs) => !withData.has(rs)).length;
		return missing > 0 ? m.map_panel_missing_note({ missing, total: expected.length }) : null;
	});
	/** "Joint lists count for every partner" — above a single Gemeinde, a joint list like "CDU/FWV" is
	 * aggregated into each partner family, which shows as shares adding up to more than 100 %. (A single
	 * Gemeinde lists joint lists on their own, see splitLists on the server; the Land total is re-derived
	 * from vote counts and always sums to exactly 100 %, so the note — which says "over 100 %" — never
	 * shows there.) */
	/** Briefwahl: this place's postal votes aren't counted separately. */
	const noPostNote = $derived(
		byPost && panelBreakdown && panelBreakdown.rows.length === 0
			? focused.level === 'Wahlbezirk' && !panelWk
				? m.map_post_no_compare_wb()
				: m.map_post_none_note()
			: null
	);
	/** Briefwahl: how much of the vote came by post, e.g. "37 %". */
	const postShare = $derived.by(() => {
		if (!byPost) return null;
		const [brief, urne] = [panelBreakdown, panelSecond].map(votesCastOf);
		return brief == null || urne == null ? null : (brief / (brief + urne)) * 100;
	});

	const jointListNote = $derived(
		panelBreakdown && panelBreakdown.rows.reduce((sum, r) => sum + (r.votePercent ?? 0), 0) > 100.05
			? m.map_panel_joint_list_note()
			: null
	);
	/** Election dates whose Stuttgart Wahlbezirk results carry no postal votes: in 2019 (and the
	 * Landtagswahl 2016, on the same Bezirke) the postal districts didn't map 1:1 onto urn districts
	 * and the city never published the assignment (see stuttgart-districts/2019-05-26.json), so each
	 * Wahlbezirk shows urn votes only. */
	const STUTTGART_URN_ONLY_DATES = new Set(['2019-05-26', '2016-03-13']);

	const urnOnlyNote = $derived(
		STUTTGART_URN_ONLY_DATES.has(selectedDate) &&
			!byPost &&
			!panelWk &&
			focused.rs === STUTTGART_RS &&
			(focused.level === 'Wahlbezirk' || (focused.level === 'Gemeinde' && !leaf))
			? m.map_panel_stuttgart_urn_only_note()
			: null
	);

	const postalEstimatedNote = $derived(
		wahlbezirkPostalEstimated(selectedDate) &&
			!byPost &&
			!panelWk &&
			(focused.level === 'Wahlbezirk' ||
				(focused.level === 'Gemeinde' && focused.rs !== null && bezirkGemeinden.has(focused.rs)))
			? focused.rs === STUTTGART_RS
				? m.map_panel_postal_estimated_note_stuttgart()
				: m.map_panel_postal_estimated_note()
			: null
	);

	const changeExplanation = $derived(
		[
			changeMetric === 'Stärkste Partei' || changeMetric === '2. Stärkste Partei'
				? m.map_change_explanation_winner({ metric: selectedPartyLabel, year: compareYear })
				: m.map_change_explanation({ year: compareYear }),
			hasTwoVotes && !twoVotesOn(selectedCompareDate)
				? m.map_change_one_vote({
						year: compareYear,
						votes: selectedVoteType === '0' ? m.map_erststimmen() : m.map_zweitstimmen()
					})
				: ''
		]
			.filter(Boolean)
			.join('\n')
	);

	const panelFootnote = $derived(
		panelWk || leaf ? m.map_panel_footnote_leaf() : m.map_panel_footnote_drill()
	);

	// ---- Map-area chrome ----------------------------------------------------------------------
	const modeBadgeText = $derived(
		wahlkreisActive
			? m.map_mode_wahlkreis()
			: splitting || changing || byPost || dotMode
				? visualModeLabel(selectedVisualMode)
				: hasTwoVotes
					? selectedVoteType === '0'
						? m.map_erststimmen()
						: m.map_zweitstimmen()
					: currentElectionDescription
	);
	const statusLineText = $derived.by(() => {
		if (wahlkreisActive)
			return `${m.map_status_region_count({ count: scopedGeojson.features.length, level: m.map_mode_wahlkreis() })} · ${electionLabelText}`;
		if (leaf) return `${m.map_hover_tiefste_ebene()} · ${electionLabelText}`;
		return `${m.map_status_region_count({ count: scopedGeojson.features.length, level: levelPlural(displayLevel) })} · ${electionLabelText}`;
	});

	const legendMode = $derived(
		legend?.type === 'parties'
			? 'party'
			: legend?.type === 'turnout'
				? 'turnout'
				: legend?.type === 'diff'
					? 'diff'
					: 'hochburg'
	);
	const legendTitle = $derived(
		changing
			? m.map_change_label({ party: selectedPartyLabel, year: compareYear })
			: byPost
				? m.map_post_label({ party: selectedParty })
				: legendMode === 'party'
					? visualModeLabel(
							selectedVisualMode === '2. Stärkste Partei' ? '2. Stärkste Partei' : 'Stärkste Partei'
						)
					: legendMode === 'turnout'
						? m.map_info_wahlbeteiligung()
						: legendMode === 'diff'
							? m.map_split_diff_label({ party: selectedParty })
							: m.map_legend_title_hochburg({ party: selectedParty })
	);
	const legendNote = $derived(
		legendMode === 'party'
			? hasTwoVotes
				? selectedVoteType === '0'
					? m.map_legend_note_erststimme()
					: m.map_legend_note_zweitstimme()
				: ''
			: legendMode === 'diff'
				? ''
				: // the end labels already say "Pkt."; leaves room for the title
					'%'
	);
	// The backend's `regionData` results cover every region state-wide per grain (e.g. all ~44 Kreise,
	// not just the current Regierungsbezirk's 12) — the legend should only name parties actually shown
	// in the mosaic right now, so it's scoped to `displayGeojson`'s own keys, not the raw query results.
	const displayedKeySet = $derived(
		new Set(displayGeojson.features.map((f) => String(f.properties?.[keyProperty])))
	);
	const legendPartyEntries = $derived.by(() => {
		if (legendMode !== 'party') return [];
		const counts = new Map<string, { color: string; count: number }>();
		for (const item of items) {
			if (!displayedKeySet.has(item.key)) continue;
			const name = item.partyName as string | null | undefined;
			const color = (item.partyColor as string | undefined) ?? item.color;
			if (!name || !color) continue;
			const entry = counts.get(name) ?? { color, count: 0 };
			entry.count++;
			counts.set(name, entry);
		}
		return Array.from(counts, ([name, { color, count }]) => ({ name, color, count }))
			.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
			.map(({ name, color }) => ({ name, color }));
	});

	/** The hovered region's value on the *current* gradient legend's own scale (turnout % for
	 * Wahlbeteiligung, the selected party's vote share for Hochburg) — drives a position marker on the
	 * gradient bar so the legend itself answers "where does this region sit". */
	const hoveredLegendValue = $derived.by(() => {
		if (!hoverBreakdown) return null;
		if (legendMode === 'turnout') return hoverBreakdown.turnout;
		if (legendMode === 'hochburg')
			return partyRow(hoverBreakdown, selectedParty, selectedFamily)?.votePercent ?? null;
		if (legendMode === 'diff')
			return pairOf(hoverBreakdown, secondCache.get(hoveredKey!))?.diff ?? null;
		return null;
	});
	const hoveredLegendMarkerPercent = $derived.by(() => {
		if (hoveredLegendValue === null || legend?.min === undefined || legend?.max === undefined)
			return null;
		const { min, max } = legend;
		if (max === min) return 50;
		return Math.min(100, Math.max(0, ((hoveredLegendValue - min) / (max - min)) * 100));
	});

	let mapAreaEl: HTMLDivElement | undefined = $state();
	let mapWidth = $state(800);
	let mapHeight = $state(600);
	$effect(() => {
		if (!mapAreaEl) return;
		const el = mapAreaEl;
		const measure = () => {
			mapWidth = el.clientWidth;
			mapHeight = el.clientHeight;
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});
</script>

<PageMeta {...data.meta} />

<!-- Over the map on desktop; a strip above it on phones, where the map's top is crowded. Only one
     of the two is displayed at a time (CSS), so only one is announced. -->
{#snippet liveBanner(placement: 'live-overlay' | 'live-strip')}
	<div class="live {placement}" role="status">
		{#if live?.live}
			<span class="live-dot" aria-hidden="true"></span>
			<span>{liveText}</span>
		{/if}
		{#if liveNewer}
			<button type="button" onclick={() => location.reload()}>{m.live_reload()}</button>
		{/if}
	</div>
{/snippet}

<div class={['map-root app', { embed }]}>
	{#if !embed}
		<Toolbar
			{electionOptions}
			selectedElectionType={String(selectedElectionType)}
			{onElectionChange}
			{dateOptions}
			{selectedDate}
			{onDateChange}
			{stimmeTabs}
			{ebeneOptions}
			selectedEbene={selectedEbeneValue}
			{onEbeneChange}
			{modes}
			onReset={resetView}
		/>
	{/if}

	{#if live?.live || liveNewer}{@render liveBanner('live-strip')}{/if}

	<div class="body">
		{#if !embed}
			<ResultPanel
				levelLabel={panelWk ? m.map_mode_wahlkreis() : levelSingular(focused.level)}
				code={panelWk ? panelWk.ref : panelCode}
				canGoUp={panelWk ? true : canGoUp}
				parentName={panelWk ? LAND_ROOT.name : (panelParentEntry?.name ?? '')}
				onGoUp={panelWk ? () => (selectedWahlkreis = null) : goUp}
				name={panelWk ? panelWk.name : focused.name}
				sub={panelWk ? electionLabelText : panelSub}
				turnoutLabel={m.map_info_wahlbeteiligung()}
				turnoutValue={fmtPct(panelBreakdown?.turnout)}
				eligibleLabel={m.map_stat_berechtigt()}
				eligibleValue={fmtNum(panelBreakdown?.eligible)}
				unitLabel={panelUnitLabel}
				unitValue={panelUnitValue}
				{rowsHeadingLeft}
				{rowsHeadingRight}
				rows={panelRows}
				footnote={panelFootnote}
				peopleGroups={mandateGroups}
				absolute={absoluteValues}
				{embedCode}
				detailLink={!panelWk && focused.level === 'Gemeinde' && focused.rs !== null
					? {
							href: resolve('/gemeinde/[rs]', { rs: String(focused.rs) }),
							label: m.map_gemeinde_page_link({ name: focused.name })
						}
					: null}
				analysisLink={selectedElectionType === 6 && selectedDate
					? {
							href: `${resolve('/listenspringer')}?datum=${selectedDate}`,
							label: m.map_listjump_link()
						}
					: null}
				onToggleAbsolute={() => (absoluteValues = !absoluteValues)}
				notes={[
					noPostNote,
					missingNote,
					missingStationsNote(panelBreakdown),
					jointListNote,
					urnOnlyNote,
					postalEstimatedNote,
					panelBreakdown?.postalElsewhere ? m.map_panel_postal_elsewhere_note() : null
				].filter((n) => n !== null)}
				explanation={splitting
					? m.map_split_explanation()
					: changing
						? changeExplanation
						: byPost
							? postShare === null
								? null
								: m.map_post_explanation({ share: fmtPct(postShare) })
							: dotMode && dotData
								? m.map_dots_explanation({ n: fmtNum(dotData.perDot) })
								: null}
				seats={panelBreakdown?.seatTotal
					? panelBreakdown.rows.map((r) => ({
							name: r.partyName,
							color: r.color,
							seats: r.seats ?? 0
						}))
					: null}
			>
				<SearchBox {findPlaces} {findPeople} />
			</ResultPanel>
		{/if}

		<div class="map-area" bind:this={mapAreaEl}>
			<MapView
				geojson={displayGeojson}
				fitBoundsGeojson={fitGeojson}
				labelGeojson={displayGeojson}
				{sourceKey}
				{keyProperty}
				{items}
				onFeatureClick={handleFeatureClick}
				onFeatureHover={handleFeatureHover}
				labelProperty="name"
				animateFit
				dots={dotData?.dots ?? null}
			/>

			{#if !wahlkreisActive}
				<BreadcrumbPill
					{crumbs}
					onCrumbClick={goTo}
					showUp={canGoUp}
					upLabel={m.map_breadcrumb_back()}
					onUp={goUp}
				/>
			{/if}

			<ModeBadge
				text={modeBadgeText}
				partyOptions={hochburgPartyOptions}
				{selectedParty}
				partyColor={changeMetric ? '#9c4a2f' : (legend?.color ?? '#9c4a2f')}
				onPartyChange={onHbPartyChange}
				{compareOptions}
				selectedCompare={selectedCompareDate}
				{onCompareChange}
			/>

			{#if dotMode && dotData}
				<Legend
					mode="party"
					title={m.map_dots_legend({ n: fmtNum(dotData.perDot) })}
					note=""
					partyEntries={dotData.entries}
				/>
			{:else if legend}
				<Legend
					mode={legendMode}
					title={legendTitle}
					note={legendNote}
					partyEntries={legendPartyEntries}
					turnoutMinLabel={legend.min !== undefined ? `${legend.min.toFixed(0)} %` : ''}
					turnoutMaxLabel={legend.max !== undefined ? `${legend.max.toFixed(0)} %` : ''}
					hochburgColor={legend.color ?? '#9c4a2f'}
					hochburgMinLabel={legend.min !== undefined ? `${legend.min.toFixed(0)} %` : ''}
					hochburgMaxLabel={legend.max !== undefined ? `${legend.max.toFixed(0)} %` : ''}
					diffMinLabel={legend.min !== undefined ? fmtDiff(legend.min) : ''}
					diffMaxLabel={legend.max !== undefined ? fmtDiff(legend.max) : ''}
					diffPlusWord={changing
						? m.map_change_legend_gain()
						: byPost
							? m.map_post_legend_brief()
							: m.map_split_legend_erst_ahead()}
					diffMinusWord={changing
						? m.map_change_legend_loss()
						: byPost
							? m.map_post_legend_urne()
							: m.map_split_legend_zweit_ahead()}
					markerPercent={hoveredLegendMarkerPercent}
				/>
			{/if}

			<StatusLine text={statusLineText} />

			{#if live?.live || liveNewer}{@render liveBanner('live-overlay')}{/if}

			{#if embed}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- viewHref is resolve('/') plus the view's query string -->
				<a class="embed-link" href={viewHref} target="_blank" rel="noopener">
					{m.map_brand_name()}
					{m.map_brand_region()} ↗
				</a>
			{/if}

			<HoverCard
				point={hoverPoint}
				containerWidth={mapWidth}
				containerHeight={mapHeight}
				data={hoverData}
			/>
		</div>
	</div>
</div>

<style>
	.app {
		height: 100vh;
		width: 100%;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.body {
		flex: 1;
		display: flex;
		min-height: 0;
	}
	.map-area {
		flex: 1;
		min-width: 0;
		position: relative;
		overflow: hidden;
		background: var(--map-bg-surface-muted);
	}
	.live {
		position: absolute;
		left: 50%;
		top: 60px; /* below the breadcrumb/mode-badge row; the bottom belongs to the legend */
		transform: translateX(-50%);
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 8px;
		max-width: calc(100% - 24px);
		padding: 7px 12px;
		border-radius: 18px;
		background: var(--map-bg-surface);
		border: 1px solid var(--map-border-strong);
		box-shadow: var(--map-shadow-card);
		font-size: 12.5px;
		font-weight: 500;
		color: var(--map-ink);
	}
	.live-strip {
		display: none;
	}
	.live-dot {
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--map-accent);
		animation: live-pulse 1.6s ease-in-out infinite;
	}
	@keyframes live-pulse {
		50% {
			opacity: 0.3;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.live-dot {
			animation: none;
		}
	}
	.live button {
		flex: none;
		white-space: nowrap;
		font: 600 12px var(--map-font-body);
		padding: 4px 10px;
		border-radius: 12px;
		border: none;
		background: var(--map-ink);
		color: var(--map-on-dark);
		cursor: pointer;
	}
	.embed-link {
		position: absolute;
		left: 12px;
		bottom: 34px;
		z-index: 2;
		padding: 6px 10px;
		border-radius: 6px;
		border: 1px solid var(--map-border-strong);
		background: var(--map-bg-surface);
		box-shadow: var(--map-shadow-card);
		color: var(--map-ink);
		font-size: 12px;
		font-weight: 600;
		text-decoration: none;
	}
	@media (max-width: 759px) {
		/* Map on top, panel below at full width; the page scrolls instead of clipping. */
		.app {
			height: auto;
			min-height: 100vh;
			overflow: visible;
		}
		.body {
			flex-direction: column;
		}
		.map-area {
			flex: none;
			/* explicit height, not just min-height: MapView's h-full needs a definite parent height */
			height: 58vh;
			min-height: 58vh;
		}
		.app.embed {
			height: 100vh;
		}
		.app.embed .map-area {
			height: 100vh;
		}
		.embed-link {
			bottom: auto;
			top: 52px;
		}
		.live-overlay {
			display: none;
		}
		.live-strip {
			display: flex;
			position: static;
			transform: none;
			max-width: none;
			border-radius: 0;
			border-width: 0 0 1px;
			box-shadow: none;
		}
	}
</style>
