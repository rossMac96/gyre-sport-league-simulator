/** Colours for the league's thirty-two clubs. The engine knows a club by id and name; this is only what it wears. */
import { CLUB_NAMES } from "../../../src/league/names";
import type { Kit } from "../athlete/look";
import { luma, rgb } from "../athlete/look";

/** home shirt, second colour, shorts, pattern (0 plain, 1 hoops, 2 halves, 3 sash, 4 chevrons, 5 yoke, 6 stripes) */
const WEAR: readonly (readonly [string, string, string, number])[] = [
	["#1f6fb5", "#f2f4f3", "#123a63", 3], ["#e2622a", "#1c2a3a", "#1c2a3a", 4], ["#2f8f5b", "#f4e9c8", "#1d5a3a", 1], ["#8fc7e8", "#17395c", "#17395c", 5],
	["#7b2438", "#e9b84a", "#4d1524", 0], ["#d9dde0", "#1d9a94", "#1d9a94", 6], ["#c23b3b", "#f3efe6", "#2a1c1c", 2], ["#f2c233", "#23324f", "#23324f", 4],
	["#5a3f92", "#f0d9ff", "#33235a", 3], ["#f5f1e6", "#d8483a", "#26384d", 1], ["#0f766a", "#f6a04d", "#0b4c45", 5], ["#f39ab0", "#3a2340", "#3a2340", 2],
	["#33414e", "#8bd3e0", "#1c252d", 6], ["#a3c43c", "#1f3a2a", "#1f3a2a", 0], ["#17395c", "#c7d94a", "#0f2640", 1], ["#e84f86", "#fff3d6", "#7a2247", 4],
	["#2aa5d8", "#ffe07a", "#145f80", 6], ["#8a6a3a", "#f4ead2", "#4c391c", 5], ["#f7f7f2", "#1f6fb5", "#1f6fb5", 3], ["#c9502e", "#f5d9a8", "#5a2010", 6],
	["#6b7f35", "#f3efd9", "#3b471b", 2], ["#123a63", "#ef7d22", "#0b2440", 0], ["#48b39b", "#13353a", "#13353a", 1], ["#b83280", "#f4f0f5", "#55173b", 5],
	["#f0a02c", "#3b2a1a", "#3b2a1a", 1], ["#4059a8", "#f5b7c6", "#26356a", 4], ["#d7c9a3", "#4a2c3c", "#4a2c3c", 3], ["#235c38", "#f0c43c", "#143b22", 6],
	["#9bb8c9", "#a12c33", "#a12c33", 2], ["#70757a", "#f4f4f0", "#33373a", 5], ["#8c2f5e", "#8fd0c4", "#4a1631", 1], ["#ee5a44", "#223f72", "#223f72", 2],
];
export interface Club { name: string; abbrev: string; kit: Kit; alt: Kit }
const kit = (w: readonly [string, string, string, number], flip = false): Kit => flip
	? { a: luma(w[0]) > 0.45 ? w[1] : "#f1f2ee", b: w[0], shorts: luma(w[0]) > 0.45 ? w[1] : "#f1f2ee", socks: w[0], pattern: 0, band: luma(w[0]) > 0.4 ? "#ef6a12" : "#e6f04a" }
	: { a: w[0], b: w[1], shorts: w[2], socks: w[0], pattern: w[3], band: luma(w[0]) > 0.4 || w[0].startsWith("#f") ? "#101418" : "#e6f04a" };
export const CLUBS: readonly Club[] = CLUB_NAMES.map((c, i) => ({ name: c.name, abbrev: c.abbrev, kit: kit(WEAR[i % WEAR.length]), alt: kit(WEAR[i % WEAR.length], true) }));
export const clubFor = (name: string): Club => CLUBS.find((c) => c.name === name) ?? CLUBS[0];
const gap = (a: string, b: string): number => { const p = rgb(a).map((v) => Math.sqrt(v)), q = rgb(b).map((v) => Math.sqrt(v)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
/** The visitors change if a glance could confuse the two sides. */
export const kitsFor = (home: Club, away: Club): [Kit, Kit] => gap(home.kit.a, away.kit.a) > 0.52 ? [home.kit, away.kit] : gap(home.kit.a, away.alt.a) > 0.4 ? [home.kit, away.alt] : [home.kit, { ...away.alt, a: "#23292f", shorts: "#23292f", b: away.kit.a, band: "#e6f04a" }];
export const OFFICIAL: Kit = { a: "#dfe94a", b: "#15191d", shorts: "#15191d", socks: "#15191d", pattern: 5, band: "#15191d" };
