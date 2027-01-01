/**
 * What the clubs glow.
 *
 * Under ultraviolet a shirt is not its daylight colour made brighter: it is whichever fluorescent ink is in it, and there
 * are only so many of those. Lighting the daylight kits violet gave thirty-two clubs in four shades of mud, and two sides
 * nobody could tell apart. So each club is dyed from the ten pigments that exist, as near its own colour as leaves the
 * other side plainly different.
 */
import type { Kit } from "../athlete/look";
import { rgb } from "../athlete/look";

export const PIGMENTS = { lime: "#b8ff1f", green: "#1fff7d", aqua: "#14ecff", blue: "#3b74ff", violet: "#a255ff", magenta: "#ff35d8", rose: "#ff3466", orange: "#ff7d14", yellow: "#ffe21f", white: "#dde8ff" } as const;
export type Pigment = keyof typeof PIGMENTS;
const NAMES = Object.keys(PIGMENTS) as Pigment[];

/** OKLab, by Bjorn Ottosson: distances in it are roughly distances to the eye. */
export const lab = (hex: string): [number, number, number] => {
	const [r, g, b] = rgb(hex), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
export const apart = (a: string, b: string): number => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
/** How far a pigment is from being this cloth's own: mostly hue, for cloth with any, and otherwise whether it is pale. */
const strays = (cloth: string, p: Pigment): number => {
	const [L, a, b] = lab(cloth), [, x, y] = lab(PIGMENTS[p]), C = Math.hypot(a, b), k = Math.min(1, C / 0.07); if (p === "white") return 0.12 + 0.55 * k + (1 - k) * (1 - L) * 0.5;
	const turn = Math.abs(Math.atan2(a * y - b * x, a * x + b * y)) / Math.PI; return k * turn + (1 - k) * 0.42;
};
/** The least two sides may differ by. Lime and yellow are 0.15 apart and orange and rose 0.16; from the gantry those are one colour. */
export const CLEAR = 0.26;
/** Each side's own ink and its trim. */
export const glowKits = (kits: readonly [Kit, Kit]): [Kit, Kit] => {
	let best = 1e9, pair: [Pigment, Pigment] = ["aqua", "orange"];
	for (const h of NAMES) for (const v of NAMES) { if (apart(PIGMENTS[h], PIGMENTS[v]) < CLEAR) continue; const c = strays(kits[0].a, h) + strays(kits[1].a, v); if (c < best) { best = c; pair = [h, v]; } }
	return [0, 1].map((s): Kit => {
		const k = kits[s], a = PIGMENTS[pair[s]], other = PIGMENTS[pair[1 - s]];
		// Trim is the club's second colour, but never the other side's.
		const b = PIGMENTS[NAMES.filter((n) => apart(PIGMENTS[n], a) > 0.18 && apart(PIGMENTS[n], other) > 0.14).sort((p, q) => strays(k.b, p) - strays(k.b, q))[0]];
		return { a, b, shorts: "#160a2e", socks: a, pattern: k.pattern, band: PIGMENTS.lime };
	}) as [Kit, Kit];
};
/** Officials wear what a launderette would call white. */
export const GLOW_OFFICIAL: Kit = { a: PIGMENTS.white, b: PIGMENTS.lime, shorts: "#160a2e", socks: PIGMENTS.white, pattern: 5, band: PIGMENTS.white };
