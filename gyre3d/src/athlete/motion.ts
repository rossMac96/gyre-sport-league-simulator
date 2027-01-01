/**
 * What a body does, as a pure function of film time.
 *
 * Because the match is already solved, a pose may look forward: the arm is cocked before
 * the throw, the hands rise to where the ball will be, the knees load before a leap. The
 * layers, in order: gait clips on the planned stride, the lean of real acceleration, the
 * stance of the duty, planted legs, then the hands.
 */
import { A, ACTIONS, DT, G, MAX_PLAYERS, S, type Flight, type Gather } from "../film/record";
import { clamp, mix, seek, smooth, wrapPi, type Film } from "../film/film";
import { ARBITER, WING1, type Track, type Tracks } from "../film/tracks";
import { B, BONES, blendPose, q4, sampleClip, v3, type Q4, type Rig, type V3 } from "./rig";
import type { AthleteAsset } from "./asset";
import { hash } from "./look";

const act = (n: (typeof ACTIONS)[number]): number => ACTIONS.indexOf(n);
const AC = { mark: act("mark"), close: act("close"), press: act("press"), guard: act("guard"), turned: act("turned"), show: act("show"), cut: act("cut"), set: act("set"), shield: act("shield"), chase: act("chase"), strip: act("strip"), procedure: act("procedure") };
const ENGAGED = new Set<number>([AC.mark, AC.close, AC.press, AC.guard, AC.turned, AC.show, AC.cut, AC.set, AC.shield, AC.strip]);
const UP: V3 = [0, 1, 0];
const ease = (t: number): number => { const c = clamp(t); return c * c * (3 - 2 * c); };
/** Interpolate keyed values with smooth tangents. */
const keys = (k: readonly (readonly [number, ...number[]])[], t: number): number[] => {
	if (t <= k[0][0]) return k[0].slice(1); const n = k.length; if (t >= k[n - 1][0]) return k[n - 1].slice(1);
	let i = 0; while (k[i + 1][0] < t) i++; const a = k[i], b = k[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, p = k[i - 1] ?? a, q = k[i + 2] ?? b, u2 = u * u, u3 = u2 * u;
	return a.slice(1).map((_, c) => { const j = c + 1, m0 = i ? ((b[j] - p[j]) / (b[0] - p[0])) * h : 0, m1 = k[i + 2] ? ((q[j] - a[j]) / (q[0] - a[0])) * h : 0; return (2 * u3 - 3 * u2 + 1) * a[j] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[j] + (u3 - u2) * m1; });
};

/** Things an official or an athlete does with an arm because of an event. */
export interface Cue { kind: "one" | "two" | "nogood" | "foul" | "pass" | "spout"; at: number; toward: [number, number] }

export interface Pose { ball: V3 | null; hands: [V3, V3]; head: V3 }

interface Stride { yaw: number; fwd: V3; left: V3; vf: number; v: number; along: number; bob: number; id: number }
/** What a moment asks of the body over and above its gait. */
interface Intent { k: number; d: Float64Array; p: V3; ball: V3 | null; def: number }
const GRID = 1 / 40;
/** Seconds each joint runs behind (or, for the head, ahead of) the trunk. */
const LAG = new Float64Array(BONES); LAG[B.head] = LAG[B.neck] = -0.03; for (const b of [B.larmL, B.larmR]) LAG[b] = 0.012; for (const b of [B.handL, B.handR]) LAG[b] = 0.024;

export class Motion {
	private readonly tmp = new Float64Array(BONES * 4); private readonly foot0: Record<string, number> = {};
	private readonly throwsBy: Flight[][] = []; private readonly gathersBy: Gather[][] = []; private readonly touchesBy: Flight[][] = []; private readonly joyBy: { at: number; big: number }[][] = []; private readonly hitsBy: { at: number; k: number; from: number }[][] = []; private readonly dead: { from: number; to: number; side: 0 | 1 }[] = [];
	private seenF = 0; private seenG = 0; private seenE = 0;
	readonly cues: Cue[] = [];
	private readonly w = new Float64Array(ACTIONS.length);
	constructor(private readonly asset: AthleteAsset, private readonly film: Film, private readonly tracks: Tracks, private readonly rigs: readonly Rig[]) {
		for (let i = 0; i < MAX_PLAYERS; i++) { this.throwsBy.push([]); this.gathersBy.push([]); this.touchesBy.push([]); this.joyBy.push([]); this.hitsBy.push([]); }
		// Find the left footfall in each gait: the moment that foot is furthest ahead.
		const r = rigs[0];
		for (const n of ["Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop"]) { let best = -9, at = 0; for (let k = 0; k < 40; k++) { sampleClip(asset.clips[n], (k / 40) * asset.clips[n].dur, true, r.q); r.p.fill(0); r.fk(); const z = r.getP(B.footL)[2]; if (z > best) { best = z; at = k / 40; } } this.foot0[n] = at + (n === "Walk_Loop" ? 0.02 : 0.05); }
	}
	/** Sort newly arrived flights, gathers and events by athlete. */
	index(): void {
		const F = this.film, row = new Map(F.players.map((p, i) => [p.id, i]));
		for (; this.seenF < F.flights.length; this.seenF++) { const f = F.flights[this.seenF]; if (f.by >= 0 && !f.leg && (f.purpose === "pass" || f.purpose === "wallPass" || f.purpose === "shot" || f.purpose === "recover")) this.throwsBy[f.by].push(f); if (f.touch && f.touch.by >= 0 && (f.touch.by !== f.by || f.purpose === "rebound")) this.touchesBy[f.touch.by].push(f); }
		for (; this.seenG < F.gathers.length; this.seenG++) { const g = F.gathers[this.seenG]; if (g.by >= 0) this.gathersBy[g.by].push(g); }
		for (; this.seenE < F.events.length; this.seenE++) {
			const e = F.events[this.seenE], hd = (e.heading * Math.PI) / 180, keep: [number, number] = [Math.sin(hd), -Math.cos(hd)];
			if (e.kind === "score") { this.dead.push({ from: e.film + 0.3, to: e.film + 3.2, side: e.side === "home" ? 0 : 1 }); const p = row.get(e.player); if (p !== undefined) this.joyBy[p].push({ at: e.film, big: e.points }); F.players.forEach((q, i) => { if (q.side === (e.side === "home" ? 0 : 1) && i !== p) this.joyBy[i].push({ at: e.film + (hash(q.id + e.index) % 40) / 100, big: 0 }); }); this.cues.push({ kind: e.points > 1 ? "two" : "one", at: e.film + 0.25, toward: keep }); }
			else if (e.kind === "foul") { const a = row.get(e.offender), b = e.victim === undefined ? undefined : row.get(e.victim); if (a !== undefined && b !== undefined) { const p = F.pos(a, e.film), q = F.pos(b, e.film), w = Math.atan2(q[0] - p[0], -(q[1] - p[1])), k = e.class === "major" ? 1 : 0.6; this.hitsBy[b].push({ at: e.film - 0.05, k, from: w }); this.hitsBy[a].push({ at: e.film - 0.05, k: k * 0.35, from: w + Math.PI }); } this.cues.push({ kind: e.class === "major" ? "foul" : "pass", at: e.film + 0.1, toward: keep }); }
			else if (e.kind === "shot" && e.outcome === "rim") this.cues.push({ kind: "nogood", at: e.film + 0.2, toward: keep });
			else if (e.kind === "spin" || e.kind === "spoutRestart") this.cues.push({ kind: "spout", at: e.film - 0.6, toward: keep });
			else if (e.kind === "matchEnd") F.players.forEach((q, i) => { if (q.side === (e.winner === "home" ? 0 : 1)) this.joyBy[i].push({ at: e.film + (hash(q.id) % 60) / 100, big: 9 }); });
		}
	}
	/** Smoothed duty weights around t, and the point they are played against. */
	private duties(p: number, t: number): V3 {
		const F = this.film, w = this.w; w.fill(0); let sum = 0, ex = 0, ez = 0, es = 1e-6; const f0 = t / DT, lo = F.sceneStart(t) / DT, hi = F.sceneEnd(t) / DT;
		for (let k = -6; k <= 6; k++) { const f = Math.round(f0) + k; if (f < lo || f > hi) continue; const u = 1 - Math.abs(f - f0) / 7; if (u <= 0) continue; const a = F.a(f, p, A.action), e = ENGAGED.has(a) ? F.a(f, p, A.ew) / S.unit : 1; w[a] += u * e; sum += u; if (ENGAGED.has(a) && e > 0) { ex += (F.a(f, p, A.ex) / S.pos) * u * e; ez -= (F.a(f, p, A.ey) / S.pos) * u * e; es += u * e; } }
		for (let i = 0; i < w.length; i++) w[i] /= sum || 1; return [ex / es, clamp(es), ez / es];
	}
	private ballLook(t: number): V3 { let x = 0, y = 0, z = 0, n = 0; for (let k = -2; k <= 3; k++) { const b = this.film.ball(clamp(t + k * 0.06, 0, this.film.length)); x += b.x; y += b.h; z -= b.y; n++; } return [x / n, y / n, z / n]; }

	/** Solved intentions on a fixed grid, kept while they are near the playhead. Only a memo: the same t always gives the same body. */
	private readonly kept: (Intent | undefined)[][] = Array.from({ length: MAX_PLAYERS }, () => new Array(64));
	private intent(row: number, k: number): Intent {
		const slot = ((k % 64) + 64) % 64, had = this.kept[row][slot]; if (had && had.k === k) return had;
		const t = k * GRID, T = this.tracks.all[row], rig = this.rigs[row], out = this.solve(row, t), x = T.px(t), z = T.pz(t), y = q4.axis(0, 1, 0, -T.heading(t)), d = new Float64Array(BONES * 4), b = this.base;
		for (let i = 0; i < BONES; i++) { const o = i * 4, r = q4.mul(i ? rig.getQ(i) : q4.mul(y, rig.getQ(0)), [-b[o], -b[o + 1], -b[o + 2], b[o + 3]]); d[o] = r[0]; d[o + 1] = r[1]; d[o + 2] = r[2]; d[o + 3] = r[3]; }
		const v: Intent = { k, d, p: [rig.p[0] - x, rig.p[1] - this.lifted, rig.p[2] - z], ball: out.ball ? [out.ball[0] - x, out.ball[1] - T.height(t), out.ball[2] - z] : null, def: this.stance }; this.kept[row][slot] = v; return v;
	}
	/** How near t is to a moment the hands must be exact for. */
	private crisp(row: number, t: number): number {
		let c = 0; const TH = this.throwsBy[row], i = seek(TH, t, (f) => f.start); for (const f of [TH[i], TH[i + 1]]) if (f) c = Math.max(c, 1 - smooth(0.10, 0.30, Math.abs(t - f.start + 0.03)));
		const GA = this.gathersBy[row], j = seek(GA, t, (g) => g.start); for (const g of [GA[j], GA[j + 1]]) if (g) c = Math.max(c, 0.8 * (1 - smooth(0.05, 0.22, Math.abs(t - g.start)))); return c;
	}
	/**
	 * The body at t. The gait is read at t exactly, because a footfall is crisp. Everything laid
	 * over it is a decision, and decisions here change between one instant and the next, so what
	 * they ask of each joint is weighed over the tenth of a second around t: an arm leaves one
	 * job early and arrives at the next, with the hand trailing the shoulder.
	 */
	pose(row: number, t: number): Pose {
		if (row >= MAX_PLAYERS) return this.official(row, t);
		const T = this.tracks.all[row], down = T.seated(t); if (down > 0.999) return this.bench(row, t, T); if (down < 0.001) return this.upright(row, t, T);
		// Sitting down and getting up: the chest goes forward over the feet while the hips travel, and the feet stay where they are.
		this.bench(row, t, T); const rig = this.rigs[row], q = Float64Array.from(rig.q), p = rig.getP(0), fl = rig.getP(B.footL), fr = rig.getP(B.footR), out = this.upright(row, t, T), k = ease(down), a = rig.getP(0), yaw = T.heading(t), over = Math.sin(Math.PI * k);
		const gl = rig.getP(B.footL), gr = rig.getP(B.footR); blendPose(rig.q, q, k); rig.setQ(B.pelvis, q4.mul(q4.axis(Math.cos(yaw), 0, -Math.sin(yaw), 0.42 * over), rig.getQ(B.pelvis))); rig.p[0] = mix(a[0], p[0], k); rig.p[1] = mix(a[1], p[1], k); rig.p[2] = mix(a[2], p[2], k); rig.fk();
		([[0, gl, fl], [1, gr, fr]] as const).forEach(([f, g, h]) => rig.leg(f, [mix(g[0], h[0], k), Math.max(rig.ankle, mix(g[1], h[1], k)), mix(g[2], h[2], k)], [Math.sin(yaw) + Math.cos(yaw) * (f ? -0.2 : 0.2), 0.3, Math.cos(yaw) - Math.sin(yaw) * (f ? -0.2 : 0.2)], q4.axis(0, 1, 0, yaw + (f ? -0.2 : 0.2))));
		return { ...out, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) };
	}
	private upright(row: number, t: number, T: Track): Pose {
		const lo = this.film.sceneStart(t), hi = this.film.sceneEnd(t), sig = mix(0.050, 0.020, this.crisp(row, t)), mid = Math.round(t / GRID), n = Math.ceil((sig * 2.6) / GRID), D = this.sum; D.fill(0); const p: V3 = [0, 0, 0], ball: V3 = [0, 0, 0]; let W = 0, bw = 0, def = 0, last: Float64Array | null = null; const wl = this.lagW; wl.fill(0);
		for (let k = mid - n; k <= mid + n; k++) {
			const at = k * GRID; if (at < lo - 1e-6 || at > hi + 1e-6 || T.seated(at) > 0.999) continue; const I = this.intent(row, k), g = Math.exp(-(((at - t) / sig) ** 2) / 2); const c0 = last ?? I.d, sg0 = this.sign; if (!last) sg0.fill(1); last = I.d; W += g; for (let a = 0; a < 3; a++) p[a] += I.p[a] * g; def += I.def * g; if (I.ball) { bw += g; for (let a = 0; a < 3; a++) ball[a] += I.ball[a] * g; }
			for (let i = 0; i < BONES; i++) { const o = i * 4, q = I.d, gg = LAG[i] ? Math.exp(-(((at - t + LAG[i] * (sig / 0.05)) / sig) ** 2) / 2) : g, sg = (q[o] * c0[o] + q[o + 1] * c0[o + 1] + q[o + 2] * c0[o + 2] + q[o + 3] * c0[o + 3] < 0 ? (sg0[i] = -sg0[i]) : sg0[i]) * gg; wl[i] += gg; D[o] += q[o] * sg; D[o + 1] += q[o + 1] * sg; D[o + 2] += q[o + 2] * sg; D[o + 3] += q[o + 3] * sg; }
		}
		const rig = this.rigs[row]; if (!last) { this.solve(row, t); return { ball: null, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) }; }
		const go = this.stride(row, t), x = T.px(t), z = T.pz(t), up = T.height(t), b = rig.q;
		for (let i = 0; i < BONES; i++) { const o = i * 4, d = q4.norm([D[o], D[o + 1], D[o + 2], D[o + 3]]), r = q4.mul(d, [b[o], b[o + 1], b[o + 2], b[o + 3]]); rig.setQ(i, i ? r : q4.mul(q4.axis(0, 1, 0, go.yaw), r)); }
		rig.p[0] = x + p[0] / W; rig.p[1] = p[1] / W + this.lift(rig, go, def / W, up); rig.p[2] = z + p[2] / W; rig.fk();
		this.legs(row, t, go, def / W, up);
		return { ball: bw > W * 0.05 ? [x + ball[0] / bw, up + ball[1] / bw, z + ball[2] / bw] : null, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) };
	}
	private readonly base = new Float64Array(BONES * 4); private readonly sum = new Float64Array(BONES * 4); private readonly lagW = new Float64Array(BONES); private readonly sign = new Float64Array(BONES); private lifted = 0; private stance = 0;
	/** The part of the pelvis' height that belongs to the instant: the bob of the stride, and leaving the floor. */
	private lift(rig: Rig, go: Stride, def: number, up: number): number { return go.bob * rig.hipHeight * (1 - 0.5 * def) + up; }
	/** The seconds after a score, when nobody is playing, and who scored. */
	private lull(t: number): { w: number; side: 0 | 1; from: number } | null { const L = this.dead, d = L[seek(L, t, (x) => x.from)]; if (!d || t > d.to) return null; return { w: ease((t - d.from) / 0.5) * ease((d.to - t) / 0.6), side: d.side, from: d.from }; }
	/** Which side the thing being played against is on, averaged long enough that a change of side is a swap of hands and not a flicker. */
	private lean(row: number, t: number, x: number, z: number, yaw: number): number { let sx = 0, sz = 0; for (const d of [-0.3, -0.15, 0, 0.15, 0.3]) { const u = clamp(t + d, this.film.sceneStart(t), this.film.sceneEnd(t)), f = Math.round(u / DT); if (!ENGAGED.has(this.film.a(f, row, A.action))) continue; sx += this.film.a(f, row, A.ex) / S.pos - x; sz += -this.film.a(f, row, A.ey) / S.pos - z; } return Math.hypot(sx, sz) < 0.05 ? 0 : wrapPi(Math.atan2(sx, sz) - yaw); }
	/** The gait alone, written to the rig's joints. */
	private stride(row: number, t: number): Stride {
		const T = this.tracks.all[row], F = this.film, rig = this.rigs[row], id = hash(F.players[row].id), quirk = (id % 1000) / 1000, yaw = T.heading(t), [vx, vz] = T.vel(t), v = Math.hypot(vx, vz), fwd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], left: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], vf = vx * fwd[0] + vz * fwd[2], fatigue = clamp(F.val(row, t, A.fatigue, S.unit)), C = this.asset.clips, q = rig.q, tm = this.tmp;
		const along = v > 0.2 ? clamp(Math.abs(vf) / v) : 1, ph = T.stride(t), rev = 1 - smooth(-0.6, 0.0, vf);
		let bob = sampleClip(C.Idle_Loop, t * (0.8 + 0.3 * fatigue) + quirk * 9, true, q)[1] * 0.15;
		// The library's runner sinks a quarter of a metre every stride. A person's hips travel eight or nine centimetres.
		const gait = (n: string, k: number, wt: number, rise: number) => { if (wt <= 0.001) return; const c = C[n]; for (const [dir, w] of [[1, 1 - rev], [-1, rev]] as const) { if (w < 0.01) continue; const o = sampleClip(c, (this.foot0[n] + ph * dir + 1) * c.dur, true, tm); blendPose(q, tm, wt * k * w); bob = mix(bob, o[1] * rise, wt * w); } };
		gait("Walk_Loop", mix(0.55, 1, along), smooth(0.15, 1.1, v), 0.7); gait("Jog_Fwd_Loop", mix(0.6, 1, along), smooth(1.7, 3.1, v), 0.34); gait("Sprint_Loop", 1, smooth(4.4, 6, v) * along, 0.5);
		return { yaw, fwd, left, vf, v, along, bob, id };
	}
	private solve(row: number, t: number): Pose {
		const T = this.tracks.all[row], F = this.film, rig = this.rigs[row], s = rig.scale, id = hash(F.players[row].id), quirk = (id % 1000) / 1000;
		const eng = this.duties(row, t), w = this.w, look = this.ballLook(t);
		const x = T.px(t), z = T.pz(t), yaw = T.heading(t), [vx, vz] = T.vel(t), v = Math.hypot(vx, vz), fwd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], left: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)];
		const vf = vx * fwd[0] + vz * fwd[2], fatigue = clamp(F.val(row, t, A.fatigue, S.unit)), rise = T.height(t);
		const [ax0, az0] = T.vel(t - 0.13, 0.1), [ax1, az1] = T.vel(t + 0.13, 0.1), acx = clamp((ax1 - ax0) / 0.26, -7, 7), acz = clamp((az1 - az0) / 0.26, -7, 7);

		// ---- the gait ----
		const D = this.lull(t), live = 1 - (D ? D.w : 0), slow = live * (1 - 0.75 * smooth(1.6, 3.4, v) - 0.25 * smooth(3.4, 5, v)), guard = w[AC.guard] * slow, mark = (w[AC.mark] + w[AC.turned] * 0.5) * slow, press = (w[AC.press] + w[AC.close] * 0.7) * slow, def = clamp(guard + mark + press);
		const go = this.stride(row, t), q = rig.q, tm = this.tmp, C = this.asset.clips; this.base.set(q);
		const ready = clamp(def * 0.75 + smooth(0.2, 0.9, w[AC.chase]) * 0.3); if (ready > 0.01) { sampleClip(C.Crouch_Idle_Loop, t * 0.9 + quirk * 7, true, tm); blendPose(q, tm, ready * 0.35 * (1 - smooth(1.5, 4, v)), 1, 6); }

		// ---- what the hands have coming ----
		const TH = this.throwsBy[row], GA = this.gathersBy[row], TO = this.touchesBy[row];
		let thr: Flight | null = null, tt = 0, pre = 0.42;
		{ const i = seek(TH, t, (f) => f.start), a = TH[i], b = TH[i + 1]; if (b && b.start - t < 0.45) { thr = b; tt = t - b.start; } else if (a && t - a.start < 0.55) { thr = a; tt = t - a.start; } if (thr?.purpose === "recover") thr = null; if (thr) { const k = seek(GA, thr.start, (g) => g.start), g = GA[k]; if (g) pre = clamp(thr.start - g.start - g.dur * 0.6, 0.14, 0.44); if (tt < -pre) thr = null; } }
		let gat: Gather | null = null, tg = 0;
		{ const i = seek(GA, t, (g) => g.start), a = GA[i], b = GA[i + 1]; if (b && b.start - t < 0.46) { gat = b; tg = t - b.start; } if (a && t - a.start < a.dur + 0.25 && !(gat && tg > -0.12)) { gat = a; tg = t - a.start; } }
		let tou: Flight | null = null, tk = 0; { const i = seek(TO, t, (f) => f.touch!.at), a = TO[i], b = TO[i + 1]; if (b && b.touch!.at - t < 0.3) { tou = b; tk = t - b.touch!.at; } else if (a && t - a.touch!.at < 0.35) { tou = a; tk = t - a.touch!.at; } if (tou && gat && Math.abs(gat.start - tou.touch!.at) < 0.1) tou = null; }
		const holding = F.step(t, G.ball) === 0 && F.step(t, G.carrier) === row;

		// ---- trunk ----
		let crouch = (0.092 * def + 0.038 * guard + 0.03 * smooth(0.5, 2, Math.hypot(acx, acz)) + 0.05 * w[AC.shield] + 0.035 * w[AC.set] + 0.02 * smooth(1, 5, v) + 0.012 * fatigue) * s, bend = 0.36 * def * (1 - 0.6 * smooth(2.5, 5, v)) - 0.12 * guard + 0.16 * w[AC.shield] + 0.05 * fatigue + 0.03 * smooth(2, 6, v), twist = 0, side = 0;
		// Load for a leap: the film knows it is coming.
		let soon = 0; for (let k = 1; k <= 7; k++) soon = Math.max(soon, clamp((T.up.at(Math.round((t + k * 0.03) / DT)) - rise) * 4) * (1 - k / 9)); if (rise < 0.03) crouch += 0.20 * soon * s;
		if (rise > 0.02) crouch *= 0.3;
		// And give at the knees when the floor comes back.
		else { let down = -1; for (let k = 1; k <= 12; k++) if (T.up.at(Math.round(t / DT) - k) > 0.05) { down = k * DT + (t / DT - Math.round(t / DT)) * DT; break; } if (down > 0) { const g = 9 * down * Math.exp(1 - 9 * down); crouch += 0.15 * g * s; bend += 0.16 * g; } }
		// A knock runs through the trunk and rings out.
		const Hs = this.hitsBy[row], hit = Hs[seek(Hs, t, (h) => h.at)], hu = hit ? t - hit.at : 9; let jolt = 0; if (hu < 1.1) { jolt = hit.k * Math.exp(-3.6 * hu) * Math.sin(Math.min(hu * 9, Math.PI * 3)); const a = wrapPi(hit.from - yaw); bend += Math.cos(a) * jolt * 0.55; side += -Math.sin(a) * jolt * 0.55; twist += Math.sin(a) * jolt * 0.8; crouch += Math.abs(jolt) * 0.10 * s; }
		// Over the coping: a hand down on it, the chest over the hand, the legs swung round the other side.
		const wall = T.over(t), prop = id % 3 ? 1 : 0; if (wall > 0) { bend += 0.42 * wall; side += (prop ? 1 : -1) * 0.34 * wall; }
		const breath = Math.sin(t * mix(1.6, 3.4, fatigue) + quirk * 6) * (0.012 + 0.03 * fatigue); bend += breath;

		const lean = clamp(Math.hypot(acx, acz) / 9.8 * 0.55, 0, 0.32), la = Math.atan2(acx, acz), run = clamp(vf * 0.017, -0.05, 0.11) * (1 - def * 0.6);
		// Throw: the shoulders open against the target and come through it.
		let power = 0; const toward: V3 = thr && thr.segs.length ? v3.norm([thr.segs[0].bx - thr.segs[0].ax, 0, -(thr.segs[0].by - thr.segs[0].ay)]) : fwd;
		const thrYaw = wrapPi(Math.atan2(toward[0], toward[2]) - yaw), tn = thr ? (tt < 0 ? tt / pre : tt / 0.5) : 0;
		if (thr) { const d = thr.segs.length ? Math.hypot(thr.segs[0].bx - thr.segs[0].ax, thr.segs[0].by - thr.segs[0].ay) : 6; power = thr.purpose === "shot" ? 1 : clamp(0.45 + d * 0.035, 0.5, 0.85); const on = tt < 0 ? ease(1 + tn) : 1 - ease(tn);
			const k = keys([[-1, 0, 0, 0], [-0.45, -0.75, -0.12, 0.10], [0, 0.42, 0.16, -0.06], [0.35, 0.62, 0.26, -0.04], [1, 0, 0, 0]], tn); twist += k[0] * power + clamp(thrYaw, -1, 1) * on; bend += k[1] * power; side += k[2] * power; crouch += 0.05 * s * Math.sin(Math.PI * clamp((tn + 1) / 1.4)) * power; }
		// Turn the chest to what is being played against, as far as a waist goes.
		if (eng[1] > 0.05 && !thr) { const e = wrapPi(Math.atan2(eng[0] - x, eng[2] - z) - yaw); twist += clamp(e, -0.6, 0.6) * eng[1] * (holding ? (w[AC.set] > 0.05 ? 0.8 : 0) : 0.75); }

		// Reach: fold the hips and the knees until the hands can have it.
		let reach: V3 | null = null, rw = 0;
		if (gat) { reach = [gat.x, gat.h, -gat.y]; rw = tg < 0 ? ease(1 + tg / 0.42) : 1 - ease(tg / (gat.dur + 0.18)); } else if (tou) { const a = tou.segs.length ? this.film.air(Math.min(tou.touch!.at, tou.end - 0.01)) : null; if (a) { reach = [a.x, a.h, -a.y]; rw = tk < 0 ? ease(1 + tk / 0.28) : 1 - ease(tk / 0.35); } }
		let shift: V3 = hu < 1.1 ? [Math.sin(hit.from) * jolt * 0.13, 0, Math.cos(hit.from) * jolt * 0.13] : [0, 0, 0];
		// Weight goes back with the arm and through the ball.
		const drive = thr ? keys([[-1, 0], [-0.5, -0.11], [0, 0.09], [0.35, 0.16], [1, 0]], tn)[0] * power * (1 - smooth(1.5, 3, v)) * s : 0; if (drive) shift = [shift[0] + toward[0] * drive, 0, shift[2] + toward[2] * drive];
		if (reach) {
			const shoulder = 1.40 * s + rise, low = shoulder - 0.42 * s - reach[1], dx = reach[0] - x, dz = reach[2] - z, far = Math.hypot(dx, dz);
			if (low > 0) { crouch += Math.min(0.40 * s, low * 0.42) * rw; bend += clamp(low * 0.95, 0, 1.05) * rw; }
			// A ball that arrives where the body already is has to be given room: the hips go back and the chest opens until it is in front of the eyes.
			const lack = clamp(0.40 * s - (dx * fwd[0] + dz * fwd[2]), 0, 0.6) * smooth(0.8, 1.2, reach[1] / s) * (1 - smooth(1.95, 2.2, (reach[1] - rise) / s)) * rw; if (lack > 0) { const g = Math.min(0.20, lack * 0.6) * s; shift = [shift[0] - fwd[0] * g, 0, shift[2] - fwd[2] * g]; bend -= lack * 0.34; }
			const parry = tou && !gat ? 1 : 0, over = clamp(far - 0.42 * s, 0, mix(0.6, 0.9, parry)), lunge = mix(0.42, 0.55, parry); if (far > 1e-3) shift = [shift[0] + (dx / far) * over * lunge * rw, 0, shift[2] + (dz / far) * over * lunge * rw];
			const a = far > 0.1 ? wrapPi(Math.atan2(dx, dz) - yaw) : 0; twist += clamp(a, -0.9, 0.9) * rw * 0.7; side += clamp(-Math.sin(a), -1, 1) * over * 0.55 * rw; bend += Math.max(0, Math.cos(a)) * over * 0.6 * rw;
		}
		const joy = this.joy(row, t), jw = joy ? joy.w * (holding || gat || tou ? 0 : 1) * (1 - smooth(4, 6, v) * 0.5) : 0; const style = Math.floor(hash(this.film.players[row].id + (joy?.at.toFixed(1) ?? "")) % 5); if (jw > 0) { bend -= (joy!.big && style === 4 ? -0.22 : 0.16) * jw; if (joy!.big && style === 4) crouch += 0.10 * s * jw; }
		// The side that let it in: heads drop, hands go to hips, somebody claps the rest back up.
		const sad = D && D.side !== F.players[row].side && !holding && !gat && !tou ? D.w * (1 - smooth(2, 3.5, v)) : 0, mope = sad > 0 ? hash(F.players[row].id + D!.from.toFixed(1)) % 4 : 0; bend += sad * [0.10, 0.03, -0.06, 0.05][mope];
		let off = 0; for (let k = -4; k <= 4; k++) off += F.step(clamp(t + k * 0.12, F.sceneStart(t), F.sceneEnd(t)), G.phase) !== 0 ? 1 / 9 : 0; const rest = ease(off) * (1 - smooth(0.3, 1, v)), blown = rest * smooth(0.22, 0.42, fatigue) * (quirk > 0.45 ? 1 : 0) * (holding ? 0 : 1); bend += blown * 0.75; crouch += blown * 0.09 * s;

		const tilt = q4.mul(q4.axis(Math.cos(la), 0, -Math.sin(la), lean), q4.axis(left[0], 0, left[2], run)), pq = q4.mul(q4.mul(tilt, q4.axis(0, 1, 0, yaw + twist * 0.22)), q4.mul(q4.axis(1, 0, 0, bend * 0.64), rig.getQ(B.pelvis)));
		rig.setQ(B.pelvis, pq);
		for (const b of [B.spine1, B.spine2, B.spine3]) rig.turn(b, q4.ypr(twist * 0.26, bend * 0.12, side * 0.33));

		// ---- legs: the pelvis sits where both feet can reach ----
		const hx = x + shift[0] - (acx / 9.8) * 0.12, hz = z + shift[2] - (acz / 9.8) * 0.12; this.stance = def; this.lifted = this.lift(rig, go, def, rise);
		rig.p[0] = hx; rig.p[1] = rig.hipHeight * mix(1.010, 0.995, smooth(0.3, 1.6, v)) + 0.016 - crouch + this.lifted; rig.p[2] = hz; rig.fk(); this.legs(row, t, go, def, rise);

		// ---- head ----
		let eye = look; if (thr && tt < 0.25 && thr.segs.length) { const g = thr.segs[0]; eye = [g.bx, g.h1, -g.by]; } else if (holding && w[AC.set] > 0.2) eye = [0, 1.5, 0]; else if (holding) { const d = F.num(t, G.heading) * Math.PI / 180; eye = [mix(x + fwd[0] * 4, Math.sin(d) * 0.8, 0.4), 1.5, mix(z + fwd[2] * 4, -Math.cos(d) * 0.8, 0.4)]; }
		if (sad > 0 && mope !== 3) eye = v3.lerp(eye, mope === 2 ? [x + fwd[0] * 3, 3.2, z + fwd[2] * 3] : [x + fwd[0] * 2.6, 0.5, z + fwd[2] * 2.6], sad * 0.85);
		if (blown > 0) eye = v3.lerp(eye, [x + fwd[0], 0.3, z + fwd[2]], blown * 0.8);
		this.gaze(rig, eye, 1);

		// ---- arms ----
		const at = (cx: number, cy: number, cz: number): V3 => v3.add(rig.getP(B.spine3), q4.rot(rig.getG(B.spine3), [cx * s, cy * s, cz * s])), dir = (a: V3): V3 => q4.rot(rig.getG(B.spine3), a);
		const poleL = dir([0.7, -0.75, -0.35]), poleR = dir([-0.7, -0.75, -0.35]);
		const busy = clamp((gat ? rw * 1.2 : 0) + (thr ? 1 : 0) + (holding ? 1 : 0) + (tou ? rw : 0)), free = 1 - busy;
		if (mark * free > 0.01) { const sway = Math.sin(t * 2.3 + quirk * 6) * 0.04; rig.arm(0, at(0.44, -0.06 + sway, 0.30), dir([0.6, -0.8, -0.2]), dir([-0.3, 0.1, 1]), mark * free * 0.85); rig.arm(1, at(-0.44, -0.04 - sway, 0.30), dir([-0.6, -0.8, -0.2]), dir([0.3, 0.1, 1]), mark * free * 0.85); }
		if (press * free > 0.01) { const b = q4.rot(q4.conj(rig.getG(B.spine3)), v3.sub(look, rig.getP(B.spine3))), l = 0.5 + 0.5 * Math.tanh(b[0] * 5), jab = 0.5 + 0.5 * Math.sin(t * 5.2 + quirk * 9); for (const n of [0, 1] as const) { const sg = n ? -1 : 1, on = n ? 1 - l : l; rig.arm(n, at(sg * mix(0.50, 0.22, on), mix(-0.10, 0.02, on), mix(0.16, 0.44 + 0.12 * jab, on)), n ? poleR : poleL, dir([0, -0.3 * on, 1]), press * free * 0.95); } }
		if (guard * free > 0.01) { const shot = F.flightAt(t), hot = shot?.purpose === "shot" && F.players[shot.by]?.side !== F.players[row].side ? 1 : 0, sway = Math.sin(t * 2.7 + quirk * 6) * 0.05; const h = 0.20 + 0.16 * hot; rig.arm(0, at(0.42 - 0.1 * hot, h + sway, 0.24), dir([0.9, -0.4, -0.2]), dir([-0.1, 0.1, 1]), guard * free * 0.95); rig.arm(1, at(-0.42 + 0.1 * hot, h - sway, 0.24), dir([-0.9, -0.4, -0.2]), dir([0.1, 0.1, 1]), guard * free * 0.95); }
		// Off the ball the arms hang. They come up as the ball gets near enough to arrive, the hand on its side leading; now and then somebody asks for it.
		const gap = Math.hypot(look[0] - x, look[2] - z), near = 1 - smooth(4, 9.5, gap), show = w[AC.show] * free * (1 - smooth(2.4, 4, v)) * eng[1] * near;
		if (show > 0.01) { const b = q4.rot(q4.conj(rig.getG(B.spine3)), v3.sub(look, rig.getP(B.spine3))), l = 0.5 + 0.5 * Math.tanh(b[0] * 1.2), h = 0.04 * Math.sin(t * 1.9 + quirk * 6); for (const n of [0, 1] as const) { const sg = n ? -1 : 1, on = n ? 1 - l : l; rig.arm(n, at(sg * mix(0.20, 0.30, on), mix(-0.30, -0.13, on) + h, mix(0.24, 0.36, on)), n ? poleR : poleL, dir([-sg * 0.6, 0.2, 0.8]), show * mix(0.65, 0.9, on)); } }
		const asks = w[AC.show] * free * smooth(3.5, 5, gap) * (1 - smooth(13, 16, gap)); if (asks > 0.01) { const c = t / 4.6 + quirk * 7, k = Math.floor(c), u = (c - k) * 4.6, on = hash(F.players[row].id + k) % 4 === 0 ? ease(u / 0.35) * ease((1.7 - u) / 0.45) : 0; if (on > 0.01) { const n = hash(F.players[row].id) % 5 ? 1 : 0, sg = n ? -1 : 1; rig.arm(n, at(sg * 0.24, 0.50 + 0.03 * Math.sin(u * 9), 0.16), dir([sg, -0.1, -0.1]), dir([0, 0, 1]), asks * on); } }
		const cut = w[AC.cut] * free * eng[1] * smooth(0.55, 0.9, w[AC.cut]) * (quirk > 0.35 ? 0.85 : 0.3) * (1 - smooth(4, 5.4, v)); if (cut > 0.01) { const l = Math.sin(this.lean(row, t, x, z, yaw)); for (const n of [0, 1] as const) { const sg = n ? -1 : 1, on = smooth(-0.1, 0.5, l * sg); rig.arm(n, at(sg * 0.30, 0.40, 0.18), dir([sg, -0.2, -0.2]), dir([0, 0.2, 1]), cut * on); } }
		if (jw > 0.01) {
			const u = t - joy!.at, pump = 0.06 * Math.sin(u * 11), both = (l: V3, pl: V3, pa: V3): void => { rig.arm(0, at(l[0], l[1], l[2]), dir(pl), dir(pa), jw); rig.arm(1, at(-l[0], l[1], l[2]), dir([-pl[0], pl[1], pl[2]]), dir([-pa[0], pa[1], pa[2]]), jw); };
			if (joy!.big && style === 0) both([0.30, 0.52 + pump, 0.06], [1, -0.1, -0.1], [-0.5, 0, 1]);                       // both arms up
			else if (joy!.big && style === 1) { rig.arm(1, at(-0.16, 0.56 + pump, 0.12), dir([-1, 0, -0.2]), dir([1, 0, 0.3]), jw); rig.arm(0, at(0.26, -0.20, 0.16), poleL, null, jw * 0.7); } // one fist to the roof
			else if (joy!.big && style === 2) both([0.62, 0.06 + 0.10 * Math.sin(u * 4), 0.10], [0.2, -1, -0.4], [0, 0.4, 1]); // wings out
			else if (joy!.big && style === 3) { rig.arm(0, at(0.34, 0.34, 0.36), dir([1, -0.6, 0]), dir([0, 0, 1]), jw); rig.arm(1, at(-0.13, 0.02 + 0.03 * Math.sin(u * 13), 0.22), poleR, dir([1, 0, -0.4]), jw); } // hand on the badge, pointing at who made it
			else if (joy!.big) both([0.30, -0.16 + pump * 1.4, 0.34], [1, -0.2, -0.3], [-1, 0.3, 0]);                           // roaring, fists low
			else if (style < 2) { const c = 0.05 + 0.11 * Math.abs(Math.sin(u * 9)); both([c, 0.10, 0.38], [0.9, -0.6, -0.2], [-1, 0, 0]); } // applause
			else if (style === 2) rig.arm(1, at(-0.22, 0.16 + 0.12 * Math.sin(u * 8), 0.30), poleR, dir([1, 0, 0]), jw);
			else both([0.28, 0.46 + pump, 0.08], [1, -0.1, -0.1], [-0.4, 0, 1]);
		}
		if (sad > 0.01) {
			if (mope < 2) for (const n of [0, 1] as const) { const sg = n ? -1 : 1, H = rig.getP(n ? B.thighR : B.thighL); rig.arm(n, v3.add(H, v3.add(v3.mul(left, sg * 0.10 * s), [fwd[0] * 0.02, 0.13 * s, fwd[2] * 0.02])), dir([sg, -0.1, -0.7]), dir([-sg, 0, 0.2]), sad * (1 - busy)); }
			else if (mope === 2) for (const n of [0, 1] as const) { const sg = n ? -1 : 1, H = rig.getP(B.head); rig.arm(n, v3.add(H, v3.add(v3.mul(dir([sg, 0, 0]), 0.07 * s), v3.mul(dir([0, 1, -0.2]), 0.17 * s))), dir([sg, 0.1, 0.1]), dir([0, -1, 0]), sad * (1 - busy)); }
			else { const c = 0.05 + 0.12 * Math.abs(Math.sin(t * 7 + quirk * 5)); for (const n of [0, 1] as const) { const sg = n ? -1 : 1; rig.arm(n, at(sg * c, 0.02, 0.38), dir([sg * 0.9, -0.7, -0.2]), dir([-sg, 0, 0]), sad * (1 - busy)); } }
		}
		// Waiting for a restart: some stand with their hands on their hips, one or both.
		const wait = rest * (1 - blown) * (1 - busy) * (1 - clamp(jw + sad)) * (1 - clamp(def)), pose = hash(F.players[row].id + "wait" + Math.floor(F.step(t, G.home) + F.step(t, G.away))) % 5; if (wait > 0.01 && pose < 3) for (const n of [0, 1] as const) { if (pose === 2 && n === (id & 1)) continue; const sg = n ? -1 : 1, H = rig.getP(n ? B.thighR : B.thighL); rig.arm(n, v3.add(H, v3.add(v3.mul(left, sg * 0.10 * s), [fwd[0] * 0.02, 0.13 * s, fwd[2] * 0.02])), dir([sg, -0.1, -0.7]), dir([-sg, 0, 0.2]), wait); }
		if (blown > 0.01) { const kn = [rig.getP(B.calfL), rig.getP(B.calfR)] as const; rig.arm(0, v3.add(kn[0], [fwd[0] * 0.07, 0.10, fwd[2] * 0.07]), dir([1, 0, 0]), dir([0, 0, -1]), blown); rig.arm(1, v3.add(kn[1], [fwd[0] * 0.07, 0.10, fwd[2] * 0.07]), dir([-1, 0, 0]), dir([0, 0, -1]), blown); }

		// A leap is thrown from the arms: back as the knees load, up as the feet go. They used to hang all the way to the top.
		if (wall < 0.01) { const load = soon * (rise < 0.03 ? 1 : 0) * free, fly = smooth(0.03, 0.26, rise) * free; for (const n of [0, 1] as const) { const sg = n ? -1 : 1; if (load > 0.01) rig.arm(n, at(sg * 0.32, -0.36, -0.22), dir([sg * 0.6, 0.2, -1]), null, load * 0.75); if (fly > 0.01) rig.arm(n, at(sg * 0.22, 0.36 + 0.05 * sg * (quirk > 0.5 ? 1 : -1), 0.24), dir([sg, -0.3, -0.1]), dir([-sg * 0.3, 0.1, 1]), fly * 0.85); } }
		if (wall > 0.02) { const r = Math.hypot(x, z) || 1, sg = prop ? -1 : 1, k = 18.02 / r, on = smooth(0.12, 0.6, wall); rig.arm(prop as 0 | 1, [x * k + left[0] * sg * 0.34 * s, 1.0, z * k + left[2] * sg * 0.34 * s], v3.add(v3.mul(left, sg), v3.mul(fwd, -0.4)), [0, -1, 0], on); rig.arm((1 - prop) as 0 | 1, at(-sg * 0.52, 0.02, 0.18), prop ? poleL : poleR, null, on * 0.8); }

		// ---- the ball in hand ----
		let ball: V3 | null = null, curl = 0.42 * (1 - clamp(def + show)) + 0.12;
		const carry = smooth(2.2, 4, v), set = clamp(w[AC.set] * 1.15) * (1 - carry), sh = w[AC.shield], away = -Math.tanh(Math.sin(this.lean(row, t, x, z, yaw)) * 2.5);
		const hold = (): V3 => { let h: V3 = [mix(0, -0.10, carry), mix(-0.13, -0.16, carry) + 0.015 * Math.sin(t * 2 + quirk * 5), mix(0.32, 0.27, carry)]; h = v3.lerp(h, [-0.30, 0.30, 0.02], set); h = v3.lerp(h, [away * 0.27, -0.22, 0.20], sh * (1 - set)); return at(h[0], h[1], h[2]); };
		/** Hands around a ball at b, `one` of them letting go as it nears 1. */
		const grip = (b: V3, one: number, wt: number) => {
			const L = dir([1, 0, 0]), Bk = dir([0, 0, -1]), D = dir([0, -1, 0]), pr = v3.norm(v3.add(v3.mul(L, 1), v3.mul(Bk, -0.5))), pl = v3.norm(v3.add(v3.mul(L, -1), v3.mul(Bk, -0.5)));
			rig.arm(1, v3.add(b, v3.add(v3.mul(L, mix(-0.115, -0.03, one) * s), v3.add(v3.mul(Bk, mix(0.09, 0.13, one) * s), v3.mul(D, mix(0.02, 0.07, one) * s)))), poleR, one > 0.5 ? dir([0, 0.15, 1]) : pr, wt);
			if (one < 0.98) rig.arm(0, v3.add(b, v3.add(v3.mul(L, 0.115 * s), v3.add(v3.mul(Bk, 0.09 * s), v3.mul(D, 0.02 * s)))), poleL, pl, wt * (1 - one));
		};
		if (gat && (tg < 0 || holding || tg < gat.dur + 0.05)) {
			const c: V3 = [gat.x, gat.h, -gat.y], one = gat.hands === 1 ? 1 : 0, main = this.handFor(T, gat.start, c);
			if (tg < 0) { const near = ease(1 + tg / 0.42), g = at(0, 0.02, 0.44), b = v3.lerp(g, c, near); this.meet(rig, b, s, one, main, near, dir, poleL, poleR); curl = mix(curl, 0.1, near); }
			else { const u = clamp(tg / gat.dur), e = ease(u), h = hold(); let b = v3.lerp(c, h, e); if (gat.bobble) b = [b[0], b[1] + 0.16 * Math.sin(Math.PI * u), b[2]]; b = this.round(rig, b, s, smooth(0, 0.3, u), dir); ball = b; const m = 1 - ease(u * 1.6); if (m > 0.02) this.meet(rig, b, s, one * (1 - u), main, 1, dir, poleL, poleR); grip(b, set, 1 - m * 0.9); curl = 0.3; }
		} else if (holding || (thr && tt < 0)) {
			ball = hold(); if (!(thr && tt < 0 && tt > -pre)) grip(ball, set, 1); curl = 0.3;
		}
		if (thr) {
			// Chest-frame path of the throwing wrist: back, up, through, across.
			const pw = power, on = clamp(tt < 0 ? 1 : 1 - ease((tt - 0.12) / 0.42)), k = keys([[-1, -0.09, -0.14, 0.24], [-0.5, -0.36, 0.16 + 0.12 * pw, -0.14 * pw], [-0.2, -0.36, 0.34, 0.02], [0, -0.20, 0.36, 0.44], [0.3, 0.06, -0.06, 0.48], [1, -0.10, -0.30, 0.28]], tn), wr = at(k[0], k[1], k[2]);
			const from = clamp(tn + 1) , blend = ease(from * 4);
			rig.arm(1, wr, dir([-1, tn < 0 ? -0.1 : -0.6, -0.3]), dir(tn < -0.1 ? [0.1, 0.5, 1] : [0.1, -0.5, 1]), on * (tt < 0 ? 1 : 1));
			const o = keys([[-1, 0.10, -0.12, 0.30], [-0.45, 0.30, 0.16, 0.42], [0, 0.34, -0.08, 0.12], [1, 0.26, -0.28, 0.12]], tn); rig.arm(0, at(o[0], o[1], o[2]), poleL, null, on * mix(0.3, 1, pw));
			if (tt < 0) { const hd = rig.getP(B.handR), fg = rig.getP(B.fing1R), palm = q4.rot(rig.getG(B.handR), [0, -1, 0]), b = v3.add(v3.lerp(hd, fg, 0.85), v3.mul(palm, 0.088)); ball = v3.lerp(ball ?? b, b, blend); }
			curl = tt < 0 ? 0.28 : 0.2;
		}
		if (tou && !gat && reach && rw > 0.01) { const n = this.handFor(T, tou.touch!.at, reach); rig.arm(n, reach, n ? poleR : poleL, dir([0, 0, 1]), rw); curl = 0.08; }
		this.fingers(rig, curl);
		return { ball, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) };
	}
	/** Plant the feet, let the pelvis down to where both can reach, and solve the knees. */
	private legs(row: number, t: number, go: Stride, def: number, rise: number): void {
		const T = this.tracks.all[row], rig = this.rigs[row], s = rig.scale, { v, vf, along, fwd, left, yaw, id } = go, x = T.px(t), z = T.pz(t);
		const air = clamp(rise / 0.12), feet = ([0, 1] as const).map((f) => {
			const o = T.foot(f, t), sgn = f ? -1 : 1; let y = rig.ankle, pitch = 0, fx = o.x, fz = o.z, fy = o.yaw;
			const pace = smooth(1.2, 5.5, v), ahead = along * (vf >= 0 ? 1 : 0.35);
			if (o.swing > 0) {
				const u = o.swing, arc = Math.sin(Math.PI * Math.pow(u, 0.82)); y += (mix(0.055, 0.17, pace) + 0.20 * pace * ahead * Math.exp(-(((u - 0.33) / 0.24) ** 2))) * arc * s;
				pitch = ahead * (mix(0.55, 1.35, pace) * Math.sin(Math.PI * clamp(u * 1.25)) * (1 - u) * 1.6 - 0.30 * Math.sin(Math.PI * clamp((u - 0.55) / 0.55)) * (1 - pace * 0.6));
				const off = ahead * smooth(0.5, 2, v); y += mix(0.085, 0.135, pace) * off * (1 - smooth(0, 0.55, u)) * s; pitch = pitch * mix(1, 0.72, off) + mix(0.62, 0.95, pace) * off * (1 - smooth(0, 0.7, u)); // the heel is already up when the toe leaves
			} else if (o.left < 0.14 && v > 0.5) { const r = 1 - clamp(o.left / 0.14), k = r * r * ahead * smooth(0.5, 2, v); pitch = mix(0.62, 0.95, pace) * k; y += mix(0.085, 0.135, pace) * k * s; }
			if (air > 0) {
				const spread = 0.10 * s * sgn, tuck = vf > 1 ? (f === (id & 1) ? 0.30 : 0.05) : 0.08 + 0.05 * f; const bx = x + left[0] * spread - fwd[0] * tuck * 0.6, bz = z + left[2] * spread - fwd[2] * tuck * 0.6;
				fx = mix(fx, bx, air); fz = mix(fz, bz, air); y = mix(y, rig.ankle + rise + tuck * 0.5 * s, air); fy = fy + wrapPi(yaw - fy) * air; pitch = mix(pitch, 0.75, air);
			}
			const wall = T.over(t); if (wall > 0) { const sw = (id % 3 ? 1 : -1) * (0.30 + 0.10 * sgn * (id % 3 ? 1 : -1)) * s, k = smooth(0.1, 0.75, wall); fx = mix(fx, x + left[0] * sw - fwd[0] * 0.12, k); fz = mix(fz, z + left[2] * sw - fwd[2] * 0.12, k); y = mix(y, rig.ankle + rise + (0.44 + 0.05 * f) * s, k); pitch = mix(pitch, 0.5, k); }
			return { p: [fx, y, fz] as V3, yaw: fy, pitch, down: o.swing === 0 && air < 0.5 };
		});
		const L = rig.thigh + rig.calf;
		let drop = 0; for (const f of [0, 1] as const) { const H = rig.getP(f ? B.thighR : B.thighL), P = feet[f].p, r = Math.hypot(P[0] - H[0], P[2] - H[2]), lim = L * (feet[f].down ? mix(0.995, 0.985, smooth(0.6, 2, v)) : 0.995), can = P[1] + Math.sqrt(Math.max(0.05, lim * lim - r * r)); drop = Math.max(drop, H[1] - can); }
		drop = Math.min(drop, 0.34); rig.p[1] -= drop; rig.fk();
		for (const f of [0, 1] as const) { const o = feet[f], k = yaw + wrapPi(o.yaw - yaw) * 0.25, sg = f ? -1 : 1, out = 0.12 + 0.35 * def, pole: V3 = [Math.sin(k) + left[0] * sg * out, 0.1, Math.cos(k) + left[2] * sg * out];
			rig.leg(f, o.p, pole, q4.mul(q4.axis(0, 1, 0, o.yaw), q4.axis(1, 0, 0, o.pitch))); if (o.down && o.pitch > 0.05) { rig.turn(f ? B.toeR : B.toeL, q4.axis(1, 0, 0, -o.pitch * 0.85)); rig.fk1(f ? B.toeR : B.toeL); } }
	}
	/** Which hand is nearer a ball at the instant it is met. Asked afresh on every frame, a turning body swapped arms half way through the reach. */
	private handFor(T: Track, at: number, b: V3): 0 | 1 { const y = T.heading(at); return (b[0] - T.px(at)) * Math.cos(y) - (b[2] - T.pz(at)) * Math.sin(y) > 0 ? 0 : 1; }
	/** A ball taken behind the head comes round it, not through it. */
	private round(rig: Rig, b: V3, s: number, w: number, dir: (a: V3) => V3): V3 {
		const c = v3.add(rig.getP(B.head), dir([0, 0.09 * s, 0.01])), d = v3.sub(b, c), r = v3.len(d), need = 0.25 * s; if (r >= need) return b;
		const f = dir([0, 0, 1]), sg = v3.dot(d, dir([1, 0, 0])) >= 0 ? 1 : -1; return v3.lerp(b, v3.mad(c, v3.norm(v3.add(d, v3.add(v3.mul(f, 0.10), dir([sg * 0.10, 0, 0])))), need), w);
	}
	/** Open hands at a ball that is arriving: fingers up for a high one, down for a low one. */
	private meet(rig: Rig, b: V3, s: number, one: number, near: 0 | 1, w: number, dir: (a: V3) => V3, poleL: V3, poleR: V3): void {
		const mid = v3.lerp(rig.getP(B.uarmL), rig.getP(B.uarmR), 0.5), d = v3.norm(v3.sub(b, mid)), side = v3.norm(v3.cross(UP, d));
		for (const n of [0, 1] as const) { const sg = n ? -1 : 1, off = one > 0.5 && n !== near; const p = off ? v3.add(mid, dir([sg * 0.42 * s, -0.18 * s, 0.10 * s])) : v3.mad(v3.mad(b, side, sg * mix(0.10, 0.02, one) * s), d, -0.11 * s); rig.arm(n, p, n ? poleR : poleL, off ? null : v3.norm(v3.mad(d, side, -sg * 0.6)), w); }
	}
	private joy(row: number, t: number): { w: number; big: number; at: number } | null {
		const L = this.joyBy[row], i = seek(L, t, (j) => j.at), j = L[i]; if (!j) return null; const dur = j.big === 9 ? 1e9 : j.big ? 1.7 + 0.5 * j.big : 0.95, u = t - j.at; if (u > dur) return null;
		return { w: ease(u / 0.22) * ease((dur - u) / 0.45), big: j.big, at: j.at };
	}
	private gaze(rig: Rig, eye: V3, w: number): void {
		const H = rig.getP(B.head), G0 = rig.getG(B.spine3), d = q4.rot(q4.conj(G0), v3.sub(eye, H)), flat = Math.hypot(d[0], d[2]), y = clamp(Math.atan2(d[0], d[2]), -1.25, 1.25) * smooth(0.1, 0.8, flat) * w, p = clamp(-Math.atan2(d[1] - 0.05, Math.max(0.3, flat)), -0.6, 0.75) * w;
		// A look behind hands over to one shoulder softly rather than whipping across the back of the neck.
		const back = 1 - smooth(2.3, 3.0, Math.abs(Math.atan2(d[0], d[2]))); rig.setQ(B.neck, q4.ypr(y * 0.4 * back, p * 0.35, 0)); rig.setQ(B.head, q4.ypr(y * 0.6 * back, p * 0.65, 0)); rig.fk1(B.neck); rig.fk1(B.head);
	}
	private fingers(rig: Rig, c: number): void {
		for (const [b, s] of [[B.fing1L, 1], [B.fing1R, -1]] as const) { rig.setQ(b, q4.axis(0, 0, 1, -s * c * 1.1)); rig.setQ(b + 1, q4.axis(0, 0, 1, -s * c * 1.5)); rig.setQ(b + 2, q4.axis(0, 1, 0, s * c * 0.5)); rig.fk1(b); rig.fk1(b + 1); rig.fk1(b + 2); }
	}
	private bench(row: number, t: number, T: Track): Pose {
		const rig = this.rigs[row], id = hash(this.film.players[row].id), C = this.asset.clips, j = this.joy(row, t), up = j ? j.w : 0; sampleClip(id % 3 ? C.Sitting_Idle_Loop : C.Sitting_Talking_Loop, t * 0.9 + (id % 97) / 10, true, rig.q);
		if (up > 0.01) { sampleClip(C.Idle_Loop, t, true, this.tmp); blendPose(rig.q, this.tmp, up); }
		const yaw = T.heading(t); rig.setQ(B.pelvis, q4.mul(q4.axis(0, 1, 0, yaw), rig.getQ(B.pelvis)));
		const sit = 0.53 * rig.scale; rig.p[0] = T.px(t) + Math.sin(yaw) * 0.25 * up; rig.p[2] = T.pz(t) + Math.cos(yaw) * 0.25 * up; rig.p[1] = mix(sit, rig.hipHeight, up); rig.fk();
		for (const f of [0, 1] as const) { const o = rig.getP(f ? B.footR : B.footL), k: V3 = [Math.sin(yaw) + Math.cos(yaw) * (f ? -0.25 : 0.25), 0.4, Math.cos(yaw) - Math.sin(yaw) * (f ? -0.25 : 0.25)]; rig.leg(f, [o[0], rig.ankle, o[2]], k, q4.axis(0, 1, 0, yaw + (f ? -0.2 : 0.2))); }
		const dir = (a: V3): V3 => q4.rot(rig.getG(B.spine3), a), at = (a: V3): V3 => v3.add(rig.getP(B.spine3), dir(v3.mul(a, rig.scale)));
		if (up > 0.01) { const p = 0.08 * Math.sin(t * 12 + id); rig.arm(0, at([0.28, 0.5 + p, 0.08]), dir([1, 0, 0]), dir([0, 0, 1]), up); rig.arm(1, at([-0.28, 0.5 + p, 0.08]), dir([-1, 0, 0]), dir([0, 0, 1]), up); }
		this.gaze(rig, this.ballLook(t), 0.9); this.fingers(rig, 0.4); return { ball: null, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) };
	}
	private official(row: number, t: number): Pose {
		const rig = this.rigs[row], T = this.tracks.all[row], C = this.asset.clips, [vx, vz] = T.vel(t), v = Math.hypot(vx, vz), yaw = T.heading(t), ph = T.stride(t), q = rig.q, fwd: V3 = [Math.sin(yaw), 0, Math.cos(yaw)], left: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)], along = v > 0.2 ? Math.abs(vx * fwd[0] + vz * fwd[2]) / v : 1;
		let bob = sampleClip(C.Idle_Loop, t + row, true, q)[1] * 0.5; for (const [n, a, b] of [["Walk_Loop", 0.2, 1.2], ["Jog_Fwd_Loop", 2, 3.2]] as const) { const k = smooth(a, b, v); if (k > 0) { const o = sampleClip(C[n], (this.foot0[n] + ph) * C[n].dur, true, this.tmp); blendPose(q, this.tmp, k * mix(0.5, 1, along)); bob = mix(bob, o[1], k); } }
		rig.setQ(B.pelvis, q4.mul(q4.axis(0, 1, 0, yaw), rig.getQ(B.pelvis)));
		const L = rig.thigh + rig.calf, feet = ([0, 1] as const).map((f) => { const o = T.foot(f, t), u = o.swing; return { p: [o.x, rig.ankle + (u > 0 ? Math.sin(Math.PI * u) * 0.10 : 0), o.z] as V3, yaw: o.yaw, pitch: u > 0 ? 0.7 * Math.sin(Math.PI * clamp(u * 1.3)) * (1 - u) * along : 0 }; });
		rig.p[0] = T.px(t); rig.p[2] = T.pz(t); rig.p[1] = rig.hipHeight * 0.99 + bob * rig.hipHeight; rig.fk(); let drop = 0; for (const f of [0, 1] as const) { const H = rig.getP(f ? B.thighR : B.thighL), P = feet[f].p, r = Math.hypot(P[0] - H[0], P[2] - H[2]); drop = Math.max(drop, H[1] - P[1] - Math.sqrt(Math.max(0.05, (L * 0.985) ** 2 - r * r))); }
		rig.p[1] -= Math.min(0.3, drop); rig.fk(); for (const f of [0, 1] as const) rig.leg(f, feet[f].p, [fwd[0] + left[0] * (f ? -0.1 : 0.1), 0, fwd[2] + left[2] * (f ? -0.1 : 0.1)], q4.mul(q4.axis(0, 1, 0, feet[f].yaw), q4.axis(1, 0, 0, feet[f].pitch)));
		this.gaze(rig, this.ballLook(t), 1);
		if (row === ARBITER) {
			const i = seek(this.cues, t, (c) => c.at), c = this.cues[i];
			if (c && t - c.at < 1.9) { const u = t - c.at, w = ease(u / 0.25) * ease((1.9 - u) / 0.35), dir = (a: V3): V3 => q4.rot(rig.getG(B.spine3), a), at = (a: V3): V3 => v3.add(rig.getP(B.spine3), dir(v3.mul(a, rig.scale))), R = [-1, 0, -0.2] as V3, Lp = [1, 0, -0.2] as V3;
				if (c.kind === "one") rig.arm(1, at([-0.20, 0.62, 0.06]), dir(R), dir([0, 0, 1]), w);
				else if (c.kind === "two") { rig.arm(0, at([0.24, 0.60, 0.06]), dir(Lp), dir([0, 0, 1]), w); rig.arm(1, at([-0.24, 0.60, 0.06]), dir(R), dir([0, 0, 1]), w); }
				else if (c.kind === "nogood") { const x = 0.10 + 0.16 * Math.abs(Math.sin(u * 5)); rig.arm(0, at([-0.02 + x * 0.6, -0.36, 0.34]), dir([1, -0.5, -0.4]), null, w); rig.arm(1, at([0.02 - x * 0.6, -0.34, 0.38]), dir([-1, -0.5, -0.4]), null, w); }
				else if (c.kind === "foul") { rig.arm(0, at([0.66, 0.06, 0.05]), dir([0, -1, 0]), dir([0, -1, 0]), w); rig.arm(1, at([-0.66, 0.06, 0.05]), dir([0, -1, 0]), dir([0, -1, 0]), w); }
				else if (c.kind === "pass") rig.arm(1, at([-0.60, 0.08, 0.22]), dir([0, -1, 0]), dir([0, 0, 1]), w);
				else rig.arm(1, at([-0.12 + 0.14 * Math.cos(u * 7), 0.60, 0.05 + 0.14 * Math.sin(u * 7)]), dir(R), dir([0, 0, 1]), w); }
		} else if (row === WING1) void 0;
		this.fingers(rig, 0.4); return { ball: null, hands: [rig.getP(B.handL), rig.getP(B.handR)], head: rig.getP(B.head) };
	}
}
export type { Q4 };
