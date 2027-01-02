import { interpolateBlues, interpolatePuOr } from 'd3-scale-chromatic';

/** Diverging scale for Stimmensplitting (Erst − Zweit, in points), symmetric around 0 over the
 * largest |value| present: purple = candidate ahead of the list, orange = list ahead, light grey = 0. */
export function diffColorScale(diffValues: number[]): (value: number) => string | undefined {
	const values = diffValues.filter((v) => Number.isFinite(v));
	if (values.length === 0) return () => undefined;
	const bound = Math.max(...values.map(Math.abs)) || 1;
	return (value: number) =>
		Number.isFinite(value) ? interpolatePuOr(0.5 - value / (2 * bound)) : undefined;
}
/** Legend bar for a colour scale. The scales are curved, CSS blends in straight lines: hence the many stops. */
const gradientCss = (scale: (t: number) => string) =>
	`linear-gradient(to right, ${Array.from({ length: 21 }, (_, i) => scale(i / 20)).join(', ')})`;

/** Legend bar for `diffColorScale`, running from +max (Erst ahead, left) to −max (Zweit ahead, right). */
export const diffGradientCss = gradientCss(interpolatePuOr);
/** Legend bar for `turnoutColorScale`, from the lowest turnout to the highest. */
export const turnoutGradientCss = gradientCss(interpolateBlues);

/** Port of shiny_colorscale_turnout: a Blues sequential scale over the turnout values present. */
export function turnoutColorScale(
	turnoutPercentValues: number[]
): (value: number) => string | undefined {
	const values = turnoutPercentValues.filter((v) => Number.isFinite(v));
	if (values.length === 0) return () => undefined;
	const min = Math.min(...values);
	const max = Math.max(...values);
	return (value: number) => {
		if (!Number.isFinite(value)) return undefined;
		const t = max === min ? 0.5 : (value - min) / (max - min);
		return interpolateBlues(t);
	};
}

function hexToRgb(hex: string): [number, number, number] {
	const clean = hex.replace('#', '');
	const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	r /= 255;
	g /= 255;
	b /= 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h: number;
	if (max === r) h = ((g - b) / d) % 6;
	else if (max === g) h = (b - r) / d + 2;
	else h = (r - g) / d + 4;
	h *= 60;
	if (h < 0) h += 360;
	return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	let r: number, g: number, b: number;
	if (h < 60) [r, g, b] = [c, x, 0];
	else if (h < 120) [r, g, b] = [x, c, 0];
	else if (h < 180) [r, g, b] = [0, c, x];
	else if (h < 240) [r, g, b] = [0, x, c];
	else if (h < 300) [r, g, b] = [x, 0, c];
	else [r, g, b] = [c, 0, x];
	return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function rgbToHex(r: number, g: number, b: number): string {
	return (
		'#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')
	);
}

/** HSL-lightness approximation of R colorspace::lighten/darken (amount in [0, 1]). */
function adjustLightness(hex: string, amount: number): string {
	const [r, g, b] = hexToRgb(hex);
	const [h, s, l] = rgbToHsl(r, g, b);
	const newL = amount >= 0 ? l + (1 - l) * amount : l + l * amount;
	return rgbToHex(...hslToRgb(h, s, Math.max(0, Math.min(1, newL))));
}

/** A party colour made legible as a 2px line/dot on the light surface: very light ones (FDP
 * yellow, Tierschutz grey) are darkened until they stand out; everything else is unchanged. */
export function lineColor(hex: string): string {
	const lum = (c: string) => {
		const [r, g, b] = hexToRgb(c).map((v) => {
			const x = v / 255;
			return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	let c = hex;
	for (let i = 0; i < 6 && lum(c) > 0.45; i++) c = adjustLightness(c, -0.15);
	return c;
}

/** Average of several hex colours — a joint list's colour from its partners' (e.g. Volt + ÖDP). */
export function mixColors(hexes: string[]): string {
	if (hexes.length === 0) return '#cfc8ba';
	const rgbs = hexes.map(hexToRgb);
	const avg = (i: number) => Math.round(rgbs.reduce((s, c) => s + c[i], 0) / rgbs.length);
	return rgbToHex(avg(0), avg(1), avg(2));
}

/** Washed-out version of a party colour — Veränderung's "same winner as before" fill. */
export function paleColor(hex: string): string {
	return adjustLightness(hex, 0.65);
}

/** Square RGBA tile of 45° stripes alternating `a` and `b` (hex), for a MapLibre `fill-pattern`.
 * `b` gets the wider band (2:1) — callers pass the currently stronger party as `b` so it reads as
 * the dominant colour. The stripe period divides the tile size, so tiles repeat seamlessly. */
export function stripeImage(a: string, b: string, size = 20) {
	const [ca, cb] = [hexToRgb(a), hexToRgb(b)];
	const data = new Uint8Array(size * size * 4);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const [r, g, bl] = (x + y) % size < size / 3 ? ca : cb;
			data.set([r, g, bl, 255], (y * size + x) * 4);
		}
	return { width: size, height: size, data };
}

/** Both ends of a party's scale: its colour lightened and darkened. */
const partyColorEnds = (hex: string) => [adjustLightness(hex, 0.5), adjustLightness(hex, -0.5)];
/** Legend bar for `partyColorScale`, from the lowest share to the highest. */
export const partyGradientCss = (hex: string) =>
	`linear-gradient(to right, ${partyColorEnds(hex).join(', ')})`;

/**
 * Port of shiny_colorscale_party: an interpolated scale from a lightened to a darkened version of
 * one party's brand color, over the vote-share values present. Used for the "Hochburg" map mode.
 */
export function partyColorScale(
	votePercentValues: number[],
	partyColorHex: string
): (value: number) => string | undefined {
	const values = votePercentValues.filter((v) => Number.isFinite(v));
	const [light, dark] = partyColorEnds(partyColorHex);
	if (values.length === 0) return () => undefined;
	const min = Math.min(...values);
	const max = Math.min(100, Math.max(...values));
	const [lr, lg, lb] = hexToRgb(light);
	const [dr, dg, db] = hexToRgb(dark);
	return (value: number) => {
		if (!Number.isFinite(value)) return undefined;
		const t = max === min ? 0.5 : (value - min) / (max - min);
		const clamped = Math.max(0, Math.min(1, t));
		return rgbToHex(
			Math.round(lr + (dr - lr) * clamped),
			Math.round(lg + (dg - lg) * clamped),
			Math.round(lb + (db - lb) * clamped)
		);
	};
}
