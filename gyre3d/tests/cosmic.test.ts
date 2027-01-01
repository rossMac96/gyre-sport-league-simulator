/**
 * Cosmic night is a light show pointed at people, over a match that has to stay readable. These hold it to that: both
 * sides told apart in the dark, no laser in the seats, nothing that flashes fast enough to hurt, and a floor that only
 * remembers steps somebody took. And, being a function of the clock, it must be the same however playback arrived.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { partsAt } from "../src/cosmic/band";
import { BAR, BEAT, change, deskAt, LASERS, LOW, PHRASE, pulseAt, reach, type RGB } from "../src/cosmic/desk";
import { apart, CLEAR, glowKits } from "../src/cosmic/palette";
import { LASTS, marksAt, MOST } from "../src/cosmic/phosphor";
import { NIGHT, TOUR } from "../src/cosmic/tour";
import { Film } from "../src/film/film";
import { record, rosterOf } from "../src/film/record";
import { exhibition } from "../src/film/setup";
import { Tracks } from "../src/film/tracks";
import { CLUBS } from "../src/league/clubs";
import { Reel } from "../src/led/reel";
import { idleShow, showAt, type House, type Names, type Show } from "../src/led/show";

const INK: [RGB, RGB] = [[0, 1, 1], [1, 0.4, 0]], LIVE: House = { phase: "live", u: 0 }; let F: Film, T: Tracks, N: Names;
const shown = (t: number, house = LIVE): Show => showAt(F, t, house, N, [0.1, 0.1], ["A", "B", "C"]), ballAt = (t: number): [number, number, number] | null => { const b = F.ball(t); return b.visible ? [b.x, b.h, -b.y] : null; }, desk = (t: number, house = LIVE) => deskAt(shown(t, house), ballAt(t), ballAt(t), INK);
beforeAll(() => { const s = exhibition(NIGHT.seed, NIGHT.home, NIGHT.away), roster = rosterOf(s.request); F = new Film(roster); for (const c of record(s.request, s.rngState)) F.add(c); T = new Tracks(F, F.players.map(() => 0.1)); T.extend(); N = { club: ["Harbour Gyre", "Northgate Keep"], abbrev: ["HAR", "NGK"], who: (id) => F.players.find((p) => p.id === id)! }; });

describe("the inks", () => {
	it("tell every pair of clubs apart in the dark", () => { let least = 9; for (const a of CLUBS) for (const b of CLUBS) { if (a === b) continue; const [x, y] = glowKits([a.kit, b.kit]); least = Math.min(least, apart(x.a, y.a)); } expect(least).toBeGreaterThanOrEqual(CLEAR); });
	it("are the same for a pairing every time", () => { expect(glowKits([CLUBS[3].kit, CLUBS[8].kit])).toEqual(glowKits([CLUBS[3].kit, CLUBS[8].kit])); });
});
describe("the lighting desk", () => {
	const times = (): number[] => { const out: number[] = []; for (let t = 5; t < F.length; t += 2.37) out.push(t); for (const f of F.flights) if (f.purpose === "shot") for (let k = 0; k <= 1; k += 0.25) out.push(f.start + (f.end - f.start) * k); for (const e of F.events) if (e.kind === "score") for (const d of [0.1, 0.8, 2, 3.5]) out.push(Math.min(F.length, e.film + d)); return out; };
	it("never points a laser at the seats", () => { const bad: string[] = []; for (const t of times()) desk(t).lasers.forEach((l, i) => { if (reach(l.from, l.dir).hit === "seats") bad.push(`${i} at ${t.toFixed(2)}`); }); for (let u = 0; u < 60; u += 0.7) for (const phase of ["intro", "break", "end"] as const) desk(phase === "end" ? F.length : 0, { phase, u }).lasers.forEach((l, i) => { if (reach(l.from, l.dir).hit === "seats") bad.push(`${i} in ${phase} ${u}`); }); for (let u = 0; u < PHRASE * 24; u += 0.61) deskAt(idleShow(u, u * 0.1), null, null, INK).lasers.forEach((l, i) => { if (reach(l.from, l.dir).hit === "seats") bad.push(`${i} idle ${u}`); }); expect(bad.slice(0, 5)).toEqual([]); });
	it("aims every light properly", () => { for (const t of times()) { const d = desk(t); expect(d.lasers).toHaveLength(LASERS); for (const b of [...d.lasers, ...d.movers]) { expect(Math.hypot(...b.dir)).toBeCloseTo(1, 5); expect(Number.isFinite(b.k) && b.k >= 0 && b.k < 4 && b.col.every((c) => Number.isFinite(c) && c >= 0)).toBe(true); } } });
	it("is the same however playback arrived", () => { const ts = [9, 70, 301.2, 612, F.length - 1], on = ts.map((t) => desk(t)); for (let i = ts.length - 1; i >= 0; i--) expect(desk(ts[i])).toEqual(on[i]); });
	it("sends the floor's lasers after a shot", () => { const f = F.flights.filter((x) => x.purpose === "shot" && x.end - x.start > 0.35)[2], t = f.start + (f.end - f.start) * 0.6, b = ballAt(t)!, d = desk(t); let near = 0; for (const l of d.lasers.slice(0, LOW)) { const v = b.map((x, i) => x - l.from[i]), k = v[0] * l.dir[0] + v[1] * l.dir[1] + v[2] * l.dir[2]; if (Math.hypot(v[0] - l.dir[0] * k, v[1] - l.dir[1] * k, v[2] - l.dir[2] * k) < 1.2) near++; } expect(near).toBe(LOW); });
	it("flashes under three times a second, and not at all for anyone who asked for less", () => { let peaks = 0; const dt = 1 / 240; for (let t = 100; t < 110; t += dt) if (pulseAt(t) > pulseAt(t - dt) && pulseAt(t) >= pulseAt(t + dt)) peaks++; expect(peaks / 10).toBeLessThan(3); expect(peaks / 10).toBeCloseTo(1 / BEAT, 0); expect(deskAt(shown(100), null, null, INK, true).pulse).toBe(0); });
	it("starts from house lights and ends at cosmic", () => { expect(change(0)).toMatchObject({ house: 1, uv: 0, rig: 0 }); expect(change(1)).toMatchObject({ house: 0, uv: 1, rig: 1 }); for (let m = 0.01; m < 1; m += 0.01) { const a = change(m - 0.01), b = change(m); /* The lamps go out in banks, and none comes back. */ expect(b.house).toBeLessThanOrEqual(a.house); expect(b.rig).toBeGreaterThanOrEqual(a.rig); expect(b.drop).toBeGreaterThanOrEqual(a.drop); } });
});
describe("the floor", () => {
	it("glows only where a foot came down, and forgets", () => { for (const t of [40, 200.5, 700]) { const M = marksAt(F, T, t); expect(M.length).toBeGreaterThan(20); expect(M.length).toBeLessThanOrEqual(MOST); for (const m of M) { expect(m.age).toBeLessThanOrEqual(LASTS); expect(m.age).toBeGreaterThanOrEqual(0); if (!m.ball) expect(T.all[m.row].feet.some((L) => L.some((s) => s.x === m.x && s.z === m.z && s.land <= t))).toBe(true); } } });
	it("is the same however playback arrived", () => { const a = marksAt(F, T, 300); marksAt(F, T, 900); expect(marksAt(F, T, 300)).toEqual(a); });
});
describe("the band", () => {
	it("keeps four to the floor, and opens every phrase with a crash", () => { const steps = (PHRASE / BEAT) * 4; for (let n = 0; n < steps * 2; n++) { const p = partsAt(n, 0.8); expect(p.crash).toBe(n % steps === 0 ? 1 : 0); if (n % 4 === 0 && n % steps < steps - 16) expect(p.kick).toBe(1); } expect(steps / 16).toBe(PHRASE / BAR); });
	it("plays more when the hall is louder", () => { const sum = (e: number): number => { let s = 0; for (let n = 0; n < 128; n++) { const p = partsAt(n, e); s += p.arp + p.tune + p.open; } return s; }; expect(sum(0.9)).toBeGreaterThan(sum(0.1) * 1.3); });
});
describe("the tour", () => {
	it("starts with the lights on, puts them out, and finds every moment in the match", () => { const R = new Reel(F, TOUR); expect(R.at(1).dark).toBe(0); expect(R.at(8).dark).toBe(1); expect(R.list.map((s) => s.title)).toEqual(expect.arrayContaining(["Two points", "The lasers follow the shot", "Last orders"])); expect(R.length).toBeGreaterThan(80); expect(R.length).toBeLessThan(120); });
	it("frames every second from inside the hall", () => { const R = new Reel(F, TOUR); for (let T = 0; T < R.length; T += 0.5) { const n = R.at(T), r = Math.hypot(n.lens.pos[0], n.lens.pos[2]); expect([...n.lens.pos, ...n.lens.at, n.lens.fov].every(Number.isFinite), `${n.shot.title} ${n.u}`).toBe(true); expect(r).toBeLessThan(26); expect(r).toBeGreaterThan(1.6); expect(n.lens.pos[1]).toBeGreaterThan(0.3); } });
});
