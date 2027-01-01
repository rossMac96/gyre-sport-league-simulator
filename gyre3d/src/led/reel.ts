/**
 * The boards, shown off: about a hundred seconds that run themselves, over a real match.
 *
 * Somebody watching a match looks at the ball, and the boards are at their best when nobody is asked to look at them. This
 * looks at them. Like everything else here it is a function of its own clock, so any second of it can be drawn alone.
 * Nothing in it is staged: each moment is found in the match, and one that the match did not have is left out.
 */
import type { Lens, V3 } from "../camera/lenses";
import { clamp, mix, smooth, type Film } from "../film/film";
import { G, type FilmEvent } from "../film/record";
import type { House } from "./show";
import { LANES } from "./layout";

/** The match it runs over. A change to the engine makes it another match, which is why no moment below is looked up by its time. */
export const REEL = { seed: "boards29", home: 0, away: 1 };
export interface Shot { title: string; line: string; dur: number; t(u: number): number; house(u: number): House; lens(u: number, t: number): Lens; /** From house lights to cosmic, where a shot has its own idea of it. */ dark?(u: number): number }
/** What a tour is made of: shots for the first minute and a half of film, and shots that need the whole match. */
export interface Script { opening(F: Film): Shot[]; moments(F: Film): Shot[]; dark: number }
export interface Now { shot: Shot; index: number; u: number; t: number; house: House; lens: Lens; fade: number; dark: number }
const D = Math.PI / 180, LIVE: House = { phase: "live", u: 0 }, at = (b: number, r: number, y: number): V3 => [Math.sin(b) * r, y, -Math.cos(b) * r];
const cam = (pos: V3, to: V3, fov: number, aperture = 0): Lens => ({ pos, at: to, fov, focus: Math.hypot(pos[0] - to[0], pos[1] - to[1], pos[2] - to[2]), aperture, near: 0.05 });
const run = (from: number, speed = 1) => (u: number): number => from + u * speed, live = (): House => LIVE;

/** What needs no more than the first minute of film, so it can play while the rest is being solved. */
const opening = (F: Film): Shot[] => {
	const lamp = 128 * D, y0 = LANES.coping.y + 0.52, heading = (t: number): number => F.num(t, G.heading) * D;
	return [
		{ title: "Gyre, in lights", line: "Every board in the hall is one picture, and it knows where the Window is", dur: 13.6, t: () => 0, house: (u) => ({ phase: "intro", u }), lens: (u) => { const k = smooth(0, 13.6, u), b = 200 * D - k * 1.1; return cam(at(b, 15.5 + 9 * k, 1.5 + 9.5 * k), [0, mix(8.6, 5.2, k), 0], 66); } },
		{ title: "One lamp, one texel", line: "The coping's lamps sit 13 millimetres apart, each with its red, green and blue", dur: 9, t: run(34), house: live, lens: (u) => { const k = smooth(1.6, 8.6, u), d = 0.16 + 6.4 * k * k, b = lamp - 0.05 * k; return cam(at(b + 0.02, 17.96 - d, y0 + 0.5 * k), at(lamp + 0.01, 17.98, y0 - 0.02), mix(38, 46, k)); } },
		{ title: "The sponsors get a studio", line: "Solid lettering, lit and turned inside the wall: eight brands, eight sets", dur: 11, t: run(50), house: live, lens: (u) => { const b = (96 + 7.2 * u) * D; return cam(at(b - 0.16, 13.9, 1.25), at(b + 0.05, 18, 0.52), 42); } },
		{ title: "The ferry goes all the way round", line: "The fascia is 135 metres of one canvas, with no seam to stop at", dur: 8, t: run(19), house: live, lens: (u) => { const b = (20 + 4.2 * u) * D; return cam(at(b + 0.1, 15.6, 2.5), at(b, 21.5, 1.62), 38); } },
		{ title: "The boards keep the Window's time", line: "At each hour of the dial: how long until the Window opens there", dur: 11, t: run(66), house: live, lens: (u, t) => { const b = heading(t) + 0.34 * dirAt(F, t); return cam(at(b + 0.5, 5.2, 4.2), at(b - 0.04, 17.6, 0.9), 50); } },
		{ title: "The crown shows the match", line: "Live pictures from a second camera, and the Window's dial for anyone looking up", dur: 8, t: run(78), house: live, lens: (u) => { const b = (190 - 2.5 * u) * D; return cam(at(b, mix(12, 17.5, smooth(0, 8, u)), mix(1.7, 5.4, smooth(0, 8, u))), [0, 13.2, 0], 40); } },
	];
};
const dirAt = (F: Film, t: number): number => { const a = F.num(Math.max(0, t - 0.4), G.heading), b = F.num(t + 0.4, G.heading); return b < a ? -1 : 1; };
/** On the floor beside the play, looking past it at the stretch of wall the moment starts from, and turning to follow it round. */
const beside = (b: number, off = 0.75, r = 9.5, fov = 52) => (u: number): Lens => cam(at(b + off + 0.012 * u, r, 2.5), at(b - 0.22 * Math.sign(off) - 0.03 * u * Math.sign(off), 18, 1.5), fov);
const moments = (F: Film): Shot[] => {
	const E = F.events, out: Shot[] = [], find = (f: (e: FilmEvent) => boolean): FilmEvent | undefined => E.find((e) => e.film > 90 && f(e)), clear = (e: FilmEvent): boolean => !E.some((x) => x !== e && x.film > e.film - 6 && x.film < e.film + 5 && (x.kind === "score" || x.kind === "turnEnd")), add = (e: FilmEvent | undefined, lead: number, dur: number, title: string, line: string, lens: (e: FilmEvent) => Shot["lens"]): void => { if (e) out.push({ title, line, dur, t: run(e.film - lead), house: live, lens: lens(e) }); };
	const mouth = (e: FilmEvent): number => ("headingAtEntry" in e && typeof e.headingAtEntry === "number" ? e.headingAtEntry : e.heading) * D;
	add(find((e) => e.kind === "score" && e.points === 1 && clear(e)), 2.4, 7.6, "A shot hushes the hall", "The boards dim, a light runs ahead of the ball, and the score spreads from the Window", (e) => beside(mouth(e)));
	add(find((e) => e.kind === "shot" && e.outcome === "blocked_warden" && clear(e)), 1.4, 4.4, "Blocked", "The shutters come down where the Warden stands", (e) => beside(mouth(e), -0.8));
	add(find((e) => e.kind === "foul" && e.class === "major"), 1.0, 5.4, "Major foul", "One colour nobody mistakes for an advertisement", (e) => beside(mouth(e), 0.9, 8.5));
	add(find((e) => e.kind === "score" && e.points > 1 && clear(e)), 1.6, 7.4, "Two points", "The crowd, the floor and the shirts take their light from the wall", (e) => (u) => { const b = mouth(e), k = smooth(2.2, 6.5, u); return cam(at(b - 0.95 - 0.2 * k, 11 + 4 * k, 1.9 + 1.4 * k), at(b + 0.3 * (1 - k), 18 - 12 * k, 1.6 + 1.6 * k), 54 + 8 * k); });
	const te = E.filter((e) => e.kind === "turnEnd").slice(-1)[0]; add(te, 9.4, 9.2, "Ten seconds", "Every board counts", () => (u) => { const b = Math.PI + 0.25 - 0.05 * u; return cam(at(b, 17.2, 3.2 + 0.1 * u), [0, 7.2, 0], 66); });
	const end = E[E.length - 1]; if (end?.kind === "matchEnd") out.push({ title: "Full time", line: "House lights down; the winners have the hall", dur: 11, t: () => F.length, house: (u) => ({ phase: "end", u }), lens: (u) => { const b = Math.PI - 0.3 + 0.055 * u, k = smooth(0, 11, u); return cam(at(b, 17 + 8 * k, 3.4 + 7.4 * k), [0, mix(6.4, 5.2, k), 0], 66); } }); return out;
};

export const BOARDS: Script = { opening, moments, dark: 0 };
export class Reel {
	private shots: Shot[] | null = null; private readonly open: Shot[]; time = 0;
	constructor(readonly film: Film, readonly script: Script = BOARDS) { this.open = script.opening(film); }
	get list(): Shot[] { if (!this.shots && this.film.done) this.shots = [...this.open, ...this.script.moments(this.film)]; return this.shots ?? this.open; }
	/** Seconds in all, or as much as can be promised before the match is solved. */
	get length(): number { return this.list.reduce((s, x) => s + x.dur, 0); }
	/** It waits on the last opening shot, still running, if the match is not yet solved; and starts again when it is over. */
	tick(dt: number): Now { this.time += dt; const L = this.length; if (this.film.done && this.time >= L) this.time -= L; else if (!this.film.done) this.time = Math.min(this.time, L - 0.4); return this.at(this.time); }
	skip(n: number): void { const L = this.list, i = clamp(this.at(this.time).index + n, 0, L.length - 1); this.time = L.slice(0, i).reduce((s, x) => s + x.dur, 0); }
	at(T: number): Now { const L = this.list; let i = 0, u = Math.max(0, T); while (i < L.length - 1 && u >= L[i].dur) u -= L[i++].dur; const shot = L[i], t = clamp(shot.t(u), 0, this.film.length); return { shot, index: i, u, t, house: shot.house(u), dark: shot.dark?.(u) ?? this.script.dark, lens: shot.lens(u, t), fade: smooth(0, 0.3, u) * (1 - smooth(shot.dur - 0.25, shot.dur, u)) }; }
}
