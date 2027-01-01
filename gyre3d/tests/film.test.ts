/**
 * The film is a recording, not a second opinion: it must say what the engine said, and a
 * second of it must look the same however playback arrived there. Nothing checked either.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { gyreEngine } from "../../src/engine/engine";
import { Rng } from "../../src/rng/Rng";
import { parseAsset, type AthleteAsset } from "../src/athlete/asset";
import { lookOf } from "../src/athlete/look";
import { Motion } from "../src/athlete/motion";
import { B, Rig } from "../src/athlete/rig";
import { Director } from "../src/camera/director";
import { Lenses } from "../src/camera/lenses";
import { Calls } from "../src/film/calls";
import { Film } from "../src/film/film";
import { ACTIONS, G, MAX_PLAYERS, record, rosterOf, type Chunk } from "../src/film/record";
import { exhibition, type MatchSetup } from "../src/film/setup";
import { Tally } from "../src/film/tally";
import { ACTORS, Tracks, VAULT } from "../src/film/tracks";
import { mannerAt } from "../src/lab/manner";
import { BANDS, measure, type Manner, type Metric } from "../src/lab/measure";
import { clubFor, kitsFor } from "../src/league/clubs";

interface Reel { setup: MatchSetup; chunks: Chunk[]; film: Film; tracks: Tracks; rigs: Rig[]; motion: Motion }
const asset: AthleteAsset = (() => { const b = readFileSync(new URL("../public/athlete.bin", import.meta.url)); return parseAsset(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); })();
/** `step` is how many chunks arrive before the tracks are asked to grow. */
const reel = (setup: MatchSetup, chunks: Chunk[], step: number): Reel => {
	const film = new Film(rosterOf(setup.request)), kits = kitsFor(clubFor(setup.request.home.name), clubFor(setup.request.away.name)), rigs: Rig[] = [];
	for (let i = 0; i < ACTORS; i++) { const p = film.players[i], l = lookOf(p?.id ?? `official-${i}`, p ? setup.heights[p.id] : 178, kits[p?.side ?? 0], p?.number ?? 0, i); rigs.push(new Rig(asset, l.mix, l.scale)); }
	const tracks = new Tracks(film, rigs.map((r) => Math.abs(r.off[13][0]))), motion = new Motion(asset, film, tracks, rigs);
	chunks.forEach((c, i) => { film.add(c); if (i % step === step - 1 || film.done) { tracks.extend(); motion.index(); } }); return { setup, chunks, film, tracks, rigs, motion };
};

let R: Reel;
beforeAll(() => { const s = exhibition("tests", 0, 1); R = reel(s, [...record(s.request, s.rngState)], 1); });

describe("the recording", () => {
	it("ends in the engine's own result", () => {
		const own = gyreEngine.simulate(R.setup.request, Rng.fromState(R.setup.rngState));
		expect(R.film.result?.score).toEqual(own.score); expect(R.film.result?.byTurn).toEqual(own.byTurn); expect(R.film.result?.players).toEqual(own.players);
	});
	it("shows the score the events give at every second", () => {
		const F = R.film; for (const e of F.events) { const t = Math.min(F.length, e.film + 0.08); if (F.events.some((x) => x.kind === "score" && Math.abs(x.film - t) < 0.12)) continue; expect([F.step(t, G.home), F.step(t, G.away)]).toEqual([e.score[0], e.score[1]]); }
	});
	it("tallies to the box score", () => {
		const T = new Tally(R.film).to(R.film.length); let checked = 0;
		for (const p of R.film.result!.players) { const l = T.line(p.playerId); expect(l.pts).toBe(p.points); checked++; } expect(checked).toBeGreaterThan(13);
		expect([T.side[0].pts, T.side[1].pts]).toEqual([R.film.result!.score.home, R.film.result!.score.away]);
	});
	it("gives the same tally after a rewind", () => {
		const T = new Tally(R.film), at = R.film.length * 0.4, fresh = JSON.stringify([...new Tally(R.film).to(at).who]); T.to(R.film.length); expect(JSON.stringify([...T.to(at).who])).toBe(fresh);
	});
	it("puts the right words beside every score", () => {
		const L = new Calls(R.film, "Home", "Away").get(), scores = L.filter((l) => l.e.kind === "score"); expect(scores.length).toBe(R.film.events.filter((e) => e.kind === "score").length);
		let told = 0; for (const l of scores) { const e = l.e as Extract<typeof l.e, { kind: "score" }>; const named = R.film.players.filter((p) => l.text.includes(p.name.split(" ").slice(-1)[0])); if (named.length) expect(named.some((p) => p.id === e.player || p.id === e.assist)).toBe(true); if (named.length) told++; } expect(told).toBeGreaterThan(scores.length / 2);
	});
});

describe("the bodies", () => {
	it("are a function of film time alone", () => {
		const grab = (r: Reel, row: number, t: number): string => { const p = r.motion.pose(row, t); return JSON.stringify([p, [...r.rigs[row].p], [...r.rigs[row].q]]); };
		const late = reel(R.setup, R.chunks, 7), times = [12.3, 400.77, 61.02, 903.5, 12.3];
		for (const t of times) for (let row = 0; row < ACTORS; row += 5) { if (row < MAX_PLAYERS && !R.film.players[row]) continue; const a = grab(R, row, t); R.motion.pose(row, t + 200); expect(grab(R, row, t)).toBe(a); expect(grab(late, row, t)).toBe(a); }
	});
	it("never slide a planted foot", () => {
		for (const row of [1, 4, 13, 16]) { const T = R.tracks.all[row]; for (let t = 5; t < 600; t += 0.04) for (const f of [0, 1] as const) { const a = T.foot(f, t), b = T.foot(f, t + 0.02); if (a.swing === 0 && b.swing === 0 && a.since > 0 && b.since > a.since) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6); } }
	});
	it("stay finite, above the floor and in proportion", () => {
		for (let t = 3; t < R.film.length; t += 11.3) for (let row = 0; row < ACTORS; row++) {
			if (row < MAX_PLAYERS && !R.film.players[row]) continue; const p = R.motion.pose(row, t), r = R.rigs[row]; for (const v of [...p.head, ...p.hands[0], ...p.hands[1]]) expect(Number.isFinite(v)).toBe(true);
			expect(p.head[1]).toBeGreaterThan(0.5); for (const b of [B.footL, B.footR]) if (r.getP(b)[1] < 0.02) throw new Error(`row ${row} at ${t.toFixed(2)}: ankle ${r.getP(b)[1].toFixed(3)}, hips ${r.p[1].toFixed(2)}, up ${row < MAX_PLAYERS ? R.tracks.all[row].height(t).toFixed(2) : 0}, seated ${R.tracks.all[row].seated(t).toFixed(2)}`);
		}
	});
	it("let the ball go from the hand that threw it", () => {
		const gaps: number[] = []; for (const f of R.film.flights) { if (f.by < 0 || f.leg || !["pass", "shot"].includes(f.purpose)) continue; const p = R.motion.pose(f.by, f.start - 0.01), b = R.film.ball(f.start + 0.001); if (p.ball) gaps.push(Math.hypot(p.ball[0] - b.x, p.ball[1] - b.h, p.ball[2] + b.y)); }
		// The engine launches from the body's centre and the picture eases the hand's offset out; past 1.4 m it would have to jump.
		expect(gaps.length).toBeGreaterThan(100); expect(Math.max(...gaps)).toBeLessThan(1.4);
	});
	it("keep their knees in front of them and never snap a limb", () => {
		const h = 1 / 50, at = (r: Rig, b: number): number[] => r.getP(b); let bad = 0, n = 0, snaps = 0;
		for (let t0 = 20; t0 < 900; t0 += 13.3) for (let row = 0; row < R.film.players.length; row++) {
			if (!R.film.visible(row, t0) || !R.film.visible(row, t0 + 1) || R.film.sceneEnd(t0) < t0 + 1.2) continue; const past: number[][] = [];
			for (let i = 0; i < 30; i++) { const t = t0 + i * h, r = R.rigs[row], yaw = R.tracks.all[row].heading(t); R.motion.pose(row, t); const H = at(r, B.thighL), K = at(r, B.calfL), O = at(r, B.footL), W = at(r, B.handR), x = R.tracks.all[row].px(t), z = R.tracks.all[row].pz(t);
				n++; if ((K[0] - (H[0] + O[0]) / 2) * Math.sin(yaw) + (K[2] - (H[2] + O[2]) / 2) * Math.cos(yaw) < -0.12) bad++;
				past.push([W[0] - x, W[1], W[2] - z]); if (i > 1) { const [a, b, c] = past.slice(-3); if (Math.hypot(a[0] - 2 * b[0] + c[0], a[1] - 2 * b[1] + c[1], a[2] - 2 * b[2] + c[2]) / h / h > 900) snaps++; } } }
		expect(n).toBeGreaterThan(10000); expect(bad / n).toBeLessThan(0.002); expect(snaps / n).toBeLessThan(0.0005);
	});
	it("never leave a shoe pointing backwards when they spin", () => {
		let worst = 0; for (let t = 20; t < 900; t += 0.31) for (let row = 0; row < R.film.players.length; row++) { if (!R.film.visible(row, t)) continue; const T = R.tracks.all[row]; for (const f of [0, 1] as const) worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(T.foot(f, t).yaw - T.heading(t)), Math.cos(T.foot(f, t).yaw - T.heading(t))))); }
		expect(worst).toBeLessThan(1.05);
	});
	it("never jump from one place to another within a shot", () => {
		const F = R.film; let worst = 0, where = ""; for (let i = 26; i < F.frames; i++) { if (F.isCut(i)) continue; for (let row = 0; row < F.players.length; row++) { const T = R.tracks.all[row], d = Math.hypot(T.px(i / 25) - T.px((i - 1) / 25), T.pz(i / 25) - T.pz((i - 1) / 25)); if (d > worst) { worst = d; where = `row ${row} at ${(i / 25).toFixed(2)}`; } } }
		if (worst > 0.6) throw new Error(`${worst.toFixed(2)} m in one frame, ${where}`);
	});
	it("stand up straight: no rounded backs, no crossed feet at rest", () => {
		const seen: Partial<Record<Manner, { n: number; round: number; chest: number; width: number }>> = {}, out = (m: Manner, k: Metric, v: number): number => { const b = BANDS[m][k]; return b && (v < b[0] || v > b[1]) ? 1 : 0; };
		for (let t = 15; t < R.film.length - 5; t += 4.3) for (let row = 0; row < R.film.players.length; row++) { R.motion.pose(row, t); const m = mannerAt(R.film, R.tracks, row, t), r = measure(R.rigs[row], R.tracks.all[row].heading(t)), s = (seen[m] ??= { n: 0, round: 0, chest: 0, width: 0 }); s.n++; s.round += out(m, "round", r.round); s.chest += out(m, "chest", r.chest); s.width += out(m, "width", r.width); }
		for (const m of ["stand", "walk", "jog", "run", "guard"] as const) { const s = seen[m]!; expect(s.n, m).toBeGreaterThan(100); expect(s.round / s.n, `${m}: rounded backs`).toBeLessThan(0.08); } expect(seen.stand!.chest / seen.stand!.n).toBeLessThan(0.1); expect(seen.stand!.width / seen.stand!.n).toBeLessThan(0.05);
	}, 60000);
	it("sit down rather than being seated between two frames", () => {
		let n = 0; for (let row = 0; row < R.film.players.length; row++) for (let i = 1; i < R.film.frames - 1; i++) { const T = R.tracks.all[row], a = T.seat.at(i - 1), b = T.seat.at(i); if (R.film.isCut(i) || a === b || i % 3) continue; const hip = [i - 1, i].map((f) => { R.motion.pose(row, f / 25); return R.rigs[row].p[1]; }); expect(Math.abs(hip[1] - hip[0]), `row ${row} frame ${i}`).toBeLessThan(0.12); n++; } expect(n).toBeGreaterThan(20);
	}, 60000);
	it("raise a hand to a blocked shot", () => {
		const near = R.film.flights.filter((f) => f.purpose === "rebound" && f.touch?.kind === "palm" && f.touch.by >= 0).map((f) => { const p = R.motion.pose(f.touch!.by, f.touch!.at); return Math.max(p.hands[0][1], p.hands[1][1]) - p.head[1]; }); near.sort((a, b) => a - b); expect(near.length).toBeGreaterThan(3); expect(near[near.length >> 1]).toBeGreaterThan(-0.35);
	});
	it("stand on the floor when they play the ball at the wall", () => {
		let near = 0; for (let i = 0; i < R.film.frames; i++) for (let p = 0; p < R.film.players.length; p++) { if (!R.film.visible(p, i / 25)) continue; const r = Math.hypot(R.film.a(i, p, 0), R.film.a(i, p, 1)) / 1500; if (r < 17.4 || r > 17.81) continue; near++; const wall = R.tracks.all[p].wall.at(i); if (wall > 0) { let sub = false; for (let k = -52; k <= 52 && !sub; k++) sub = i + k >= 0 && i + k < R.film.frames && !R.film.visible(p, (i + k) / 25); expect(sub, `player ${p} climbs the wall at ${i / 25} with nowhere to go`).toBe(true); } if (Math.abs(R.tracks.all[p].up.at(i) - VAULT * wall - R.film.a(i, p, 3) / 10000) > 0.01) throw new Error(`player ${p} floats at ${i / 25}`); } expect(near).toBeGreaterThan(100);
	});
	it("know every action the engine can publish", () => { for (let i = 0; i < R.film.frames; i += 50) for (let p = 0; p < R.film.players.length; p++) expect(ACTIONS[R.film.a(i, p, 5)]).toBeDefined(); });
});

describe("the gallery", () => {
	it("lays the same cuts however the film arrives", () => {
		const whole = new Director(R.film); whole.extend(); const F = new Film(R.film.players), D = new Director(F); for (const c of R.chunks) { F.add(c); D.extend(); }
		expect(D.cues).toEqual(whole.cues); expect(D.replays.map((r) => [r.at, r.from, r.to])).toEqual(whole.replays.map((r) => [r.at, r.from, r.to]));
	});
	it("keeps cuts in order and replays after what they show", () => {
		const D = new Director(R.film); D.extend(); for (let i = 1; i < D.cues.length; i++) expect(D.cues[i].start).toBeGreaterThanOrEqual(D.cues[i - 1].start);
		expect(D.replays.length).toBeGreaterThan(5); for (const r of D.replays) { expect(r.at).toBeGreaterThan(r.event.film); expect(r.from).toBeLessThan(r.event.film); expect(r.to).toBeGreaterThan(r.from); }
	});
	it("never catches: no camera is jolted between one frame and the next", () => {
		// Pixels of a 1920 picture by which a frame departs from the pan it was in. A ball placed for a restart used to kick every lens eight times a second.
		const L = new Lenses(R.film, R.tracks), H = 1 / 60, end = Math.min(R.film.length - 2, 900), bad: string[] = [];
		for (const [cam, most] of [["main", 6], ["tight", 14], ["cable", 8], ["keep", 25], ["follow", 25], ["iso", 25]] as const) {
			const c = { cam, start: 2, subject: 3 }; let a: number[] | null = null, b: number[] | null = null, scene = -1;
			for (let t = 2; t < end; t += H) { const l = L.at(c, t), n = Math.hypot(...l.at.map((v, i) => v - l.pos[i])), d = l.at.map((v, i) => (v - l.pos[i]) / n), s = R.film.sceneStart(t); if (s !== scene) { a = b = null; scene = s; } if (a && b) { const j = (Math.hypot(...d.map((v, i) => v - 2 * b![i] + a![i])) * 57.3 * 1920) / l.fov; if (j > most) bad.push(`${cam} ${j.toFixed(0)}px at ${t.toFixed(2)}`); } a = b; b = d; }
		}
		expect(bad.slice(0, 12)).toEqual([]);
	}, 120000);
	it("points every camera somewhere real", () => {
		const L = new Lenses(R.film, R.tracks); for (const cam of ["main", "tight", "cable", "reverse", "iso", "keep", "rail", "beauty", "overhead", "follow"] as const) for (let t = 5; t < 900; t += 37.7) { const l = L.at({ cam, start: t - 1, subject: 2 }, t); for (const v of [...l.pos, ...l.at, l.fov]) expect(Number.isFinite(v)).toBe(true); expect(l.fov).toBeGreaterThan(3); expect(l.fov).toBeLessThan(95); expect(l.pos[1]).toBeGreaterThan(0.2); }
	});
});
