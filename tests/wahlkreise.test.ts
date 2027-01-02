/**
 * The Wahlkreis files prepared by scripts/prepare-vote-districts.ts and prepare-geo-data.ts.
 * Run with: bun run test
 */
import { expect, test } from 'bun:test';
import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import gemeinden from '../src/lib/geo/gemeinde.json';
import bundestag from '../src/lib/geo/wahlkreis-bundestag.json';
import btw21 from '../src/lib/server/scraper/vote-districts/2021-09-26.json';
import btw25 from '../src/lib/server/scraper/vote-districts/2025-02-23.json';
import ltw16 from '../src/lib/server/scraper/vote-districts/2016-03-13.json';
import ltw21 from '../src/lib/server/scraper/vote-districts/2021-03-14.json';

type Areas<P> = FeatureCollection<Polygon | MultiPolygon, P>;

test('every Gemeinde is drawn in the Bundestagswahlkreis its votes count for', () => {
	const areas = new Map(
		(gemeinden as unknown as Areas<{ rs: number }>).features.map((f) => [f.properties.rs, f])
	);
	const wahlkreise = (bundestag as unknown as Areas<{ ref: string }>).features;
	// The Wahlkreis covering most of it: borders are simplified, so neighbours overlap by slivers.
	const drawnIn = (f: Feature<Polygon | MultiPolygon>) => {
		const box = turf.bbox(f);
		let most = { ref: 0, area: 0 };
		for (const w of wahlkreise) {
			const [west, south, east, north] = (w.bbox ??= turf.bbox(w));
			if (box[0] > east || box[2] < west || box[1] > north || box[3] < south) continue;
			const shared = turf.intersect(turf.featureCollection([f, w]));
			const area = shared ? turf.area(shared) : 0;
			if (area > most.area) most = { ref: Number(w.properties.ref), area };
		}
		return most.ref;
	};
	for (const rows of [btw21, btw25]) {
		const wrong = rows.flatMap(({ rs, districtId }) => {
			const area = areas.get(rs);
			const listed = wahlkreise.find((w) => Number(w.properties.ref) === districtId)!;
			// A point of its own decides nearly all of them; measuring overlaps takes long.
			if (!area || turf.booleanPointInPolygon(turf.pointOnFeature(area), listed)) return [];
			const drawn = drawnIn(area);
			return drawn === districtId ? [] : [{ rs, districtId, drawn }];
		});
		expect(wrong).toEqual([]);
	}
});

test('Hirrlingen and Starzach voted in Tübingen in 2016 and in Balingen in 2021', () => {
	const of = (rows: { rs: number; districtId: number }[], rs: number) =>
		rows.filter((r) => r.rs === rs).map((r) => r.districtId);
	for (const rs of [84165003018, 84165003050]) {
		expect(of(ltw16, rs)).toEqual([62]);
		expect(of(ltw21, rs)).toEqual([63]);
	}
	const moved = ltw21.filter((r, i) => r.districtId !== ltw16[i].districtId);
	expect(moved).toHaveLength(2);
});
