/**
 * Cosmic night, shown off: a minute and three quarters over a real match, starting with the house lights on, because what
 * is worth seeing first is them going out. It runs on the boards' reel (../led/reel.ts) and by its rules: a pure function
 * of its own clock, and every moment found in the match rather than staged.
 */
import type { Lens, V3 } from "../camera/lenses";
import { clamp, mix, smooth, type Film } from "../film/film";
import { G, type FilmEvent } from "../film/record";
import type { House } from "../led/show";
import type { Script, Shot } from "../led/reel";
import { MIRROR } from "./desk";

export const NIGHT = { seed: "boards29", home: 0, away: 1 };
/** How long the changeover takes, wherever it is thrown from. */
export const CHANGE = 2.8;
const D = Math.PI / 180, LIVE: House = { phase: "live", u: 0 }, live = (): House => LIVE, run = (from: number) => (u: number): number => from + u, at = (b: number, r: number, y: number): V3 => [Math.sin(b) * r, y, -Math.cos(b) * r];
const cam = (pos: V3, to: V3, fov: number, aperture = 0): Lens => ({ pos, at: to, fov, focus: Math.hypot(pos[0] - to[0], pos[1] - to[1], pos[2] - to[2]), aperture, near: 0.05 });
/** Where the play is, averaged over the second and a half around t. */
const play = (F: Film, t: number): V3 => { let x = 0, z = 0, n = 0; for (let i = -9; i <= 9; i++) { const b = F.ball(clamp(t + i * 0.085, F.sceneStart(t), F.sceneEnd(t))); if (!b.visible) continue; const w = 10 - Math.abs(i); x += b.x * w; z -= b.y * w; n += w; } return n ? [x / n, 0.9, z / n] : [0, 0.9, 6]; };
const heading = (F: Film, t: number): number => F.num(t, G.heading) * D;

const opening = (F: Film): Shot[] => [
	{ title: "Cosmic night", line: "The same match, with the house lights off and the blacklight on", dur: 13, t: run(14), house: live, dark: (u) => clamp((u - 3) / CHANGE, 0, 1), lens: (u) => { const k = smooth(0, 13, u), b = 205 * D - 0.42 * k; return cam(at(b, mix(24.5, 21.5, k), mix(9.6, 7.4, k)), [0, mix(3.6, 3.0, k), 0], 62); } },
	{ title: "Painted for this light", line: "A galaxy in the Cinder that turns with the Keep, and every law of the game in its own ink", dur: 9, t: run(30), house: live, lens: (u) => { const k = smooth(0, 9, u), b = 118 * D + 0.5 * k; return cam(at(b, mix(13.5, 7.2, k), mix(0.55, 2.6, k)), at(b + Math.PI, mix(-2, 0.5, k), mix(0.3, 0.6, k)), 56); } },
	{ title: "The floor remembers", line: "Every glowing print is a step somebody took, fading as they leave it behind", dur: 9, t: run(41), house: live, lens: (u, t) => { const p = play(F, t); return cam([p[0] * 1.12 + 0.6, 7.6, p[2] * 1.12 + 3.4], [p[0], 0, p[2]], 46); } },
	{ title: "The stands are a screen", line: "A light stick in every hand, and the hall draws on them", dur: 9, t: run(52), house: live, lens: (u) => { const b = (300 + 4.6 * u) * D; return cam(at(b + Math.PI, 9, 3.4), at(b, 30, 7.0), 58); } },
	{ title: "It has a mirror ball", line: "Each tile throws its own spot, and they land on whoever is standing there", dur: 8, t: run(63), house: live, lens: (u) => { const k = smooth(1.5, 7.5, u), b = 40 * D + 0.3 * k; return cam(at(b, mix(4.4, 9.5, k), mix(8.9, 6.2, k)), [0, mix(MIRROR.y, 4.4, k), 0], mix(34, 62, k)); } },
	{ title: "The way in", line: "Amber still means one thing in here: the Window", dur: 9, t: run(72), house: live, lens: (u, t) => { const b = heading(F, t) + 0.2 - 0.03 * u, k = smooth(0, 9, u); return cam(at(b, mix(7.6, 4.6, k), 1.55), [0, 1.35, 0], 44); } },
];
const moments = (F: Film): Shot[] => {
	const E = F.events, out: Shot[] = [], alone = (e: FilmEvent): boolean => !E.some((x) => x !== e && x.film > e.film - 6 && x.film < e.film + 5 && (x.kind === "score" || x.kind === "turnEnd")), find = (f: (e: FilmEvent) => boolean): FilmEvent | undefined => E.find((e) => e.film > 90 && f(e) && alone(e)), mouth = (e: FilmEvent): number => ("headingAtEntry" in e && typeof e.headingAtEntry === "number" ? e.headingAtEntry : e.heading) * D;
	const one = find((e) => e.kind === "score" && e.points === 1), two = find((e) => e.kind === "score" && e.points > 1);
	if (one) { const b = mouth(one); out.push({ title: "The lasers follow the shot", line: "Twelve of them leave what they are doing and go with the ball", dur: 9, t: run(one.film - 3), house: live, lens: (u) => cam(at(b + 0.62 + 0.02 * u, 14.5, 3.6), at(b - 0.2, 3.5, 2.8), 60) }); }
	if (two) { const b = mouth(two); out.push({ title: "Two points", line: "The hall takes the scorers' colour, and it snows paper", dur: 10, t: run(two.film - 2), house: live, lens: (u) => { const k = smooth(2, 9, u); return cam(at(b - 0.8 - 0.25 * k, 13 + 7 * k, 2.2 + 4.6 * k), [0, 3.4 + 0.6 * k, 0], 62); } }); }
	const w = E.find((e) => e.film > 120 && e.kind === "shot" && alone(e) && e !== one); if (w) out.push({ title: "Dressed for it", line: "Ink in the numbers, tape on the arms, paint under the eyes", dur: 9, t: run(w.film - 8), house: live, lens: (u, t) => { const p = play(F, t), b = Math.atan2(p[0], -p[2]), r = Math.hypot(p[0], p[2]); return cam(at(b + 0.28, r + 3.4, 1.55), [p[0], 1.15, p[2]], 40, 0.012); } });
	const end = E[E.length - 1]; if (end?.kind === "matchEnd") out.push({ title: "Last orders", line: "The winners have the hall until somebody finds the light switch", dur: 12, t: () => F.length, house: (u) => ({ phase: "end", u }), dark: (u) => 1 - clamp((u - 8.2) / CHANGE, 0, 1), lens: (u) => { const b = Math.PI - 0.3 + 0.05 * u, k = smooth(0, 12, u); return cam(at(b, 17 + 7 * k, 3.4 + 6.4 * k), [0, mix(6.0, 4.4, k), 0], 66); } });
	return out;
};
export const TOUR: Script = { opening, moments, dark: 1 };
