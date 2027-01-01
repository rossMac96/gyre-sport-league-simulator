/**
 * The boards make claims: that they are the kit's own lettering, that every board has a place on the canvas, that they
 * tell the truth about the Window, and that they never know a score before the hall does. Nothing held them to it.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { Film } from "../src/film/film";
import { G, record, rosterOf } from "../src/film/record";
import { exhibition } from "../src/film/setup";
import pin from "../src/led/kit/PIN.json";
import { GATE, GUTTER, LANES, layout, SHEET_W } from "../src/led/layout";
import { Reel } from "../src/led/reel";
import { houseAt, showAt, TAKE, type House, type Names, type Show } from "../src/led/show";

const LIVE: House = { phase: "live", u: 0 }, D = Math.PI / 180; let F: Film, N: Names; const shown = (t: number, house = LIVE, film = F): Show => showAt(film, t, house, N, [0.1, 0.1], ["A", "B", "C"]);
beforeAll(() => { const s = exhibition("tests", 0, 1), roster = rosterOf(s.request); F = new Film(roster); for (const c of record(s.request, s.rngState)) F.add(c); N = { club: ["Harbour Gyre", "Northgate Keep"], abbrev: ["HAR", "NGK"], who: (id) => F.players.find((p) => p.id === id)! }; });

describe("the kit", () => {
	it("is the one that was pinned, byte for byte", () => { const root = new URL("../", import.meta.url); for (const [f, sum] of Object.entries(pin.files)) expect(createHash("sha256").update(readFileSync(new URL(f, root))).digest("hex"), f).toBe(sum); });
});
describe("the canvas", () => {
	const { segs, height } = layout();
	it("gives every board its own lamps, with room round them", () => {
		for (const a of segs) { expect(a.x - GUTTER).toBeGreaterThanOrEqual(0); expect(a.x + a.w + GUTTER).toBeLessThanOrEqual(SHEET_W); expect(a.y - GUTTER).toBeGreaterThanOrEqual(0); expect(a.y + a.h + GUTTER).toBeLessThanOrEqual(height); for (const b of segs) if (a !== b) expect(a.x + a.w + 2 * GUTTER <= b.x || b.x + b.w + 2 * GUTTER <= a.x || a.y + a.h + 2 * GUTTER <= b.y || b.y + b.h + 2 * GUTTER <= a.y).toBe(true); }
	});
	it("leaves the gates to the pads, and closes the fascia", () => {
		const cop = segs.filter((s) => s.kind === "coping"), fas = segs.filter((s) => s.kind === "fascia"); expect(cop.map((s) => [s.b0, s.b1])).toEqual([[GATE, Math.PI - GATE], [Math.PI + GATE, 2 * Math.PI - GATE]]);
		expect(fas[0].s0).toBe(0); for (let i = 1; i < fas.length; i++) expect(fas[i].s0).toBeCloseTo(fas[i - 1].s1, 6); expect(fas[fas.length - 1].s1).toBeCloseTo(224, 6); expect(LANES.fascia.h * 224).toBeCloseTo(2 * Math.PI * LANES.fascia.r, 6);
	});
});
describe("the show", () => {
	it("is the same however playback arrived", () => { const ts = [3, 70, 300.2, 611, 899, F.length - 1], on = ts.map((t) => shown(t)); for (let i = ts.length - 1; i >= 0; i--) expect(shown(ts[i])).toEqual(on[i]); });
	it("knows nothing the hall does not", () => {
		for (const e of F.events.filter((x) => x.kind === "score")) { if (e.film > F.length - 1) continue; /* one that ends the match is the win */ const before = shown(e.film - 0.03), after = shown(e.film + 0.05); expect(before.take?.origin === e.headingAtEntry * D && before.take.age < 1).toBe(false); expect(["score", "two"]).toContain(after.take?.kind); expect(after.take!.origin).toBeCloseTo(e.headingAtEntry * D, 9); expect(after.take!.side).toBe(e.side === "home" ? 0 : 1); }
	});
	it("turns with the Keep, at the Keep's own speed", () => {
		let seen = 0; for (let t = 20; t < F.length - 20; t += 37) { const s = shown(t); expect(Math.cos(s.heading - F.num(t, G.heading) * D)).toBeCloseTo(1, 6); if (F.step(t, G.phase) !== 0 || F.sceneStart(t) > t - 3 || F.sceneEnd(t) < t + 3) continue; const later = F.num(t + 2, G.heading) * D, will = F.num(t, G.heading) * D + s.rate * 2; if (F.step(t + 2, G.phase) === 0) { seen++; expect(Math.abs(Math.sin((later - will) / 2))).toBeLessThan(0.03); } } expect(seen).toBeGreaterThan(10);
	});
	it("counts down the last ten seconds of a Turn and no others", () => { const e = F.events.find((x) => x.kind === "turnEnd")!; expect(shown(e.film - 4.5).count).toBeGreaterThan(0); expect(shown(e.film - 4.5).count).toBeLessThanOrEqual(10); expect(shown(e.film - 40).count).toBe(-1); });
	it("gives the hall to the winners, though film stops short of the result", () => { const e = F.events[F.events.length - 1]; if (e.kind !== "matchEnd") throw new Error("the film has no end"); const s = shown(F.length - 0.05, { phase: "end", u: 3 }); expect(s.take?.kind).toBe("win"); expect(s.take?.age).toBeCloseTo(3); expect(s.take?.side).toBe(e.winner === "home" ? 0 : 1); });
	it("keeps the house up for every second of play", () => { for (let u = 0; u < 60; u += 0.5) expect(houseAt({ phase: "live", u })).toBe(1); expect(houseAt({ phase: "intro", u: 4 })).toBeLessThan(0.1); expect(houseAt({ phase: "intro", u: 13 })).toBeCloseTo(1); });
});
describe("the reel", () => {
	it("finds each moment it names on the boards at that moment", () => {
		const R = new Reel(F), want: Record<string, readonly (keyof typeof TAKE)[]> = { "A shot hushes the hall": ["score"], Blocked: ["block"], "Two points": ["two"], "Major foul": ["foul", "off"], "Full time": ["win"] }; let T = 0, seen = 0;
		for (const s of R.list) { const kinds = new Set<string>(); for (let u = 0; u < s.dur - 0.01; u += 0.1) { const n = R.at(T + u); expect(n.shot).toBe(s); for (const v of [...n.lens.pos, ...n.lens.at]) expect(Number.isFinite(v)).toBe(true); expect(Math.hypot(n.lens.pos[0], n.lens.pos[2])).toBeGreaterThan(1.5); const k = shown(n.t, n.house).take?.kind; if (k) kinds.add(k); } const w = want[s.title]; if (w) { seen++; expect(w.some((k) => kinds.has(k)), s.title).toBe(true); } T += s.dur + 1e-9; } expect(seen).toBeGreaterThanOrEqual(3);
	});
	it("waits on its opening until the match is solved", () => { const s = exhibition("tests", 0, 1), short = new Film(F.players); short.add(record(s.request, s.rngState).next().value!); const R = new Reel(short); for (let i = 0; i < 400; i++) R.tick(0.5); expect(R.at(R.time).shot).toBe(R.list[R.list.length - 1]); });
});
