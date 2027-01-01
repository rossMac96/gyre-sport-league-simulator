/**
 * The movement lab: one athlete on a plain stage, drawn by the match's own body code.
 *
 * The hall is the wrong place to judge a posture: the camera is far off and at a slant, other
 * people are in the way, and nothing on the picture says how many degrees a back is bent. Here
 * the camera is flat on, the floor is ruled every half metre, the skeleton and a plumb line are
 * laid over the body, and the readings from `measure.ts` are printed beside it.
 *
 * `window.LAB.sheet()` draws any set of moments from any set of sides into one picture for
 * `tools/lab.mts`; the controls below do the same thing by hand.
 */
import * as THREE from "three";
import { loadAsset, type AthleteAsset } from "../athlete/asset";
import { lookOf, type Look } from "../athlete/look";
import { Motion } from "../athlete/motion";
import { B, q4, Rig, sampleClip } from "../athlete/rig";
import { Squad } from "../athlete/squad";
import { Film } from "../film/film";
import FilmWorker from "../film/film.worker?worker";
import { MAX_PLAYERS, rosterOf, type Chunk } from "../film/record";
import { exhibition } from "../film/setup";
import { ACTORS, ARBITER, Tracks } from "../film/tracks";
import { clubFor, kitsFor, OFFICIAL } from "../league/clubs";
import { actionAt, mannerAt } from "./manner";
import { BANDS, centreOfMass, faults, measure, type Manner, type Metric, type Reading } from "./measure";

export type View = "left" | "right" | "front" | "back" | "top" | "three";
/** A moment of the match, or a library clip on its own. */
export type Spec = { row: number; t: number } | { clip: string; at: number };
export interface SheetOptions { specs: Spec[]; views?: View[]; cell?: [number, number]; skeleton?: boolean; body?: boolean; numbers?: boolean; graph?: Metric[]; focus?: "all" | "torso"; title?: string }
export interface Moment { row: number; t: number; action: string; manner: Manner; r: Reading }
const LINKS: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [3, B.uarmL], [B.uarmL, B.larmL], [B.larmL, B.handL], [3, B.uarmR], [B.uarmR, B.larmR], [B.larmR, B.handR], [0, B.thighL], [B.thighL, B.calfL], [B.calfL, B.footL], [B.footL, B.toeL], [0, B.thighR], [B.thighR, B.calfR], [B.calfR, B.footR], [B.footR, B.toeR]];
const SIDE = (l: [number, number]): string => (l[1] >= B.thighR || (l[1] >= B.clavR && l[1] < B.thighR) ? "#d9480f" : l[1] >= B.clavL ? "#1864ab" : "#111");
const NAMES: Record<Metric, string> = { pelvis: "hips tilt", chest: "chest tilt", head: "head tilt", round: "back round", lean: "lean", tip: "side lean", poke: "head poke cm", shoulders: "shoulders fwd cm", shrug: "shrug cm", twist: "twist", kneeL: "knee L", kneeR: "knee R", hipL: "hip L", hipR: "hip R", elbowL: "elbow L", elbowR: "elbow R", handL: "hand L /ht", handR: "hand R /ht", air: "off floor cm", width: "feet apart cm", over: "mass fwd cm" };

class Lab {
	readonly canvas = document.createElement("canvas"); private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(); private readonly squad: Squad; private readonly key = new THREE.DirectionalLight("#fff", 2.6); private readonly floor: THREE.GridHelper; private readonly ball = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 16), new THREE.MeshLambertMaterial({ color: "#f2c230" }));
	film!: Film; tracks!: Tracks; motion!: Motion; rigs: Rig[] = []; names: string[] = []; private readonly model: Rig;
	constructor(private readonly asset: AthleteAsset) {
		this.gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); this.gl.shadowMap.enabled = true; this.gl.toneMapping = THREE.NoToneMapping; this.scene.background = new THREE.Color("#c9ced3"); this.squad = new Squad(asset); this.squad.material.envMapIntensity = 0;
		this.scene.add(this.squad.group, new THREE.HemisphereLight("#fff", "#8d9298", 2.2), this.key, this.key.target); this.key.castShadow = true; this.key.shadow.mapSize.set(1024, 1024); const sc = this.key.shadow.camera; sc.left = sc.bottom = -2; sc.right = sc.top = 2; sc.far = 12; this.key.shadow.bias = -0.001;
		const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: "#bcc2c8" })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; this.floor = new THREE.GridHelper(60, 120, "#8b949c", "#a4acb3"); this.floor.position.y = 0.002; this.ball.castShadow = true; this.scene.add(ground, this.floor, this.ball);
		const l = lookOf("lab", 180, OFFICIAL, 1, 39); this.model = new Rig(asset, l.mix, l.scale); this.squad.dress(39, l);
	}
	load(seed: string, home = 0, away = 1): Promise<void> {
		const s = exhibition(seed, home, away), players = rosterOf(s.request), kits = kitsFor(clubFor(s.request.home.name), clubFor(s.request.away.name)), looks: Look[] = []; this.rigs = []; this.names = players.map((p) => p.name);
		players.forEach((p, i) => { looks[i] = lookOf(p.id, s.heights[p.id] ?? 178, kits[p.side], p.number, i); }); for (let k = 0; k < 3; k++) looks[ARBITER + k] = lookOf(`official-${s.request.matchId}-${k}`, 176 + k * 3, OFFICIAL, 0, ARBITER + k);
		for (let i = 0; i < ACTORS; i++) { const l = looks[i] ?? looks[0]; this.rigs[i] = new Rig(this.asset, l.mix, l.scale); if (looks[i]) this.squad.dress(i, l); }
		this.film = new Film(players); this.tracks = new Tracks(this.film, this.rigs.map((r) => Math.abs(r.off[B.thighL][0]))); this.motion = new Motion(this.asset, this.film, this.tracks, this.rigs);
		return new Promise((ok, no) => { const w = new FilmWorker(); w.onmessage = (e: MessageEvent<Chunk | { error: string }>) => { if ("error" in e.data) { no(new Error(e.data.error)); return; } this.film.add(e.data); this.tracks.extend(); this.motion.index(); if (this.film.done) { w.terminate(); ok(); } }; w.onerror = (e) => no(new Error(e.message)); w.postMessage({ request: s.request, rngState: s.rngState }); });
	}
	/** Solve a moment; what comes back is where the body is and how it reads. */
	private solve(s: Spec): { rig: Rig; slot: number; x: number; z: number; yaw: number; label: string; manner: Manner; r: Reading; ball: [number, number, number] | null } {
		if ("clip" in s) { const c = this.asset.clips[s.clip], rig = this.model, o = sampleClip(c, s.at * c.dur, true, rig.q); rig.p[0] = rig.p[2] = 0; rig.p[1] = rig.hipHeight * (1 + o[1]); rig.fk(); return { rig, slot: 39, x: 0, z: 0, yaw: 0, label: `${s.clip} ${(s.at * 100).toFixed(0)}%`, manner: "stand", r: measure(rig, 0), ball: null }; }
		const K = this.tracks.all[s.row], rig = this.rigs[s.row]; const ball = this.motion.pose(s.row, s.t).ball; const [vx, vz] = K.vel(s.t), yaw = K.heading(s.t);
		return { rig, slot: s.row, x: K.px(s.t), z: K.pz(s.t), yaw, label: `${s.t.toFixed(2)}s ${actionAt(this.film, s.row, s.t)} ${Math.hypot(vx, vz).toFixed(1)}m/s`, manner: mannerAt(this.film, this.tracks, s.row, s.t), r: measure(rig, yaw), ball };
	}
	/** Every moment across, every side down, one picture; the readings come back as data too. */
	sheet(o: SheetOptions): { spec: Spec; label: string; manner: Manner; reading: Reading; faults: ReturnType<typeof faults> }[] {
		const views = o.views ?? ["left"], [w, h] = o.cell ?? [300, 420], panel = o.numbers === false ? 0 : 268, graph = o.graph?.length ? 60 * o.graph.length + 8 : 0, head = o.title ? 26 : 0, W = w * o.specs.length, out = this.canvas, dpr = 1; out.width = W * dpr; out.height = head + (h * views.length + 20 + panel + graph) * dpr;
		const c = out.getContext("2d")!; c.fillStyle = "#fff"; c.fillRect(0, 0, W, out.height); this.gl.setSize(w, h, false); const res: ReturnType<Lab["sheet"]> = []; if (o.title) { c.fillStyle = "#111"; c.font = "600 16px system-ui"; c.fillText(o.title, 8, 19); }
		o.specs.forEach((s, i) => {
			const p = this.solve(s), X = i * w; this.ball.visible = !!p.ball; if (p.ball) this.ball.position.set(...p.ball); p.rig.write(this.squad.rows, this.squad.boneOffset(p.slot)); this.squad.setBand(p.slot, false, 0, 40); this.squad.commit([p.slot], () => 1); this.squad.group.visible = o.body !== false;
			this.key.target.position.set(p.x, 1, p.z); this.floor.position.set(Math.round(p.x * 2) / 2, 0.002, Math.round(p.z * 2) / 2); const bad = faults(p.r, p.manner), bands = BANDS[p.manner];
			views.forEach((v, j) => {
				const Y = head + 20 + j * h, a = p.yaw + { left: Math.PI / 2, right: -Math.PI / 2, front: 0, back: Math.PI, top: 0, three: 0.7 }[v], torso = o.focus === "torso", span = torso ? 1.15 : 2.35, cy = v === "top" ? 0 : torso ? p.rig.getP(B.spine3)[1] + 0.08 : 1.02, C = this.cam; C.left = (-span / 2) * (w / h); C.right = -C.left; C.top = span / 2; C.bottom = -span / 2; C.near = 0.01; C.far = 20; C.updateProjectionMatrix();
				const chest = p.rig.getP(B.spine3), tx = torso ? chest[0] : p.x, tz = torso ? chest[2] : p.z; if (v === "top") { C.up.set(Math.sin(p.yaw), 0, Math.cos(p.yaw)); C.position.set(tx, 6, tz); C.lookAt(tx, 0, tz); } else { C.up.set(0, 1, 0); C.position.set(tx + Math.sin(a) * 6, cy + (v === "three" ? 1.6 : 0), tz + Math.cos(a) * 6); C.lookAt(tx, cy, tz); }
				this.key.position.set(p.x + Math.sin(a + 0.7) * 4, 5, p.z + Math.cos(a + 0.7) * 4); this.gl.render(this.scene, C); c.drawImage(this.gl.domElement, X, Y, w, h);
				const V = new THREE.Vector3(), at = (q: readonly number[]): [number, number] => { V.set(q[0], q[1], q[2]).project(C); return [X + ((V.x + 1) / 2) * w, Y + ((1 - V.y) / 2) * h]; }, line = (q: [number, number][], col: string, lw: number, dash: number[] = []) => { c.save(); c.beginPath(); c.rect(X, Y, w, h); c.clip(); c.beginPath(); q.forEach((e, k) => (k ? c.lineTo(...e) : c.moveTo(...e))); c.strokeStyle = col; c.lineWidth = lw; c.setLineDash(dash); c.stroke(); c.restore(); };
				if (o.skeleton !== false) {
					for (const l of LINKS) { const q = [at(p.rig.getP(l[0])), at(p.rig.getP(l[1]))]; line(q, "rgba(255,255,255,.75)", 4); line(q, SIDE(l), 2); }
					// Where the back would run if the rib cage sat square on the hips, against where it does.
					const crown = v2(p.rig, B.head, [0, 0.2, 0]); line([at(p.rig.getP(B.head)), at(crown)], "#111", 2);
					if (v !== "top") { const m = [0, 1, 2].map((k) => (p.rig.getP(B.footL)[k] + p.rig.getP(B.footR)[k]) / 2), g = centreOfMass(p.rig); line([at([m[0], 0, m[2]]), at([m[0], 2, m[2]])], "#c2255c", 1, [5, 4]); const q = at(g); c.fillStyle = "#c2255c"; c.beginPath(); c.arc(q[0], q[1], 4, 0, 7); c.fill(); }
				}
				c.strokeStyle = "#fff"; c.lineWidth = 2; c.strokeRect(X, Y, w, h); c.fillStyle = "#333"; c.font = "11px system-ui"; c.fillText(v, X + 6, Y + 14);
			});
			c.fillStyle = "#111"; c.font = "600 12px system-ui"; c.fillText(p.label, X + 5, head + 14, w - 8);
			if (panel) { const y0 = head + 20 + views.length * h + 14; c.font = "11.5px ui-monospace,monospace"; (Object.keys(NAMES) as Metric[]).forEach((m, k) => { const two = w >= 260, col = two ? k % 2 : 0, y = y0 + Math.floor(two ? k / 2 : k) * (two ? 22 : 12), b = bands[m], out = bad.some((f) => f.metric === m); c.fillStyle = out ? "#c92a2a" : b ? "#2b8a3e" : "#555"; c.fillText(`${NAMES[m]} ${p.r[m].toFixed(m.startsWith("hand") ? 2 : 0)}${out ? ` (${b![0]}..${b![1]})` : ""}`, X + 5 + col * (w / 2), y, two ? w / 2 - 8 : w - 8); }); }
			res.push({ spec: s, label: p.label, manner: p.manner, reading: p.r, faults: bad });
		});
		// Curves under the strip, sampled far finer than the pictures, so a pop between two frames still shows.
		const a = o.specs[0], z = o.specs[o.specs.length - 1]; if (graph && "t" in a && "t" in z) o.graph!.forEach((m, k) => {
			const y0 = out.height - graph + k * 60 + 4, n = Math.min(600, Math.max(60, Math.round((z.t - a.t) * 100))), vals = Array.from({ length: n + 1 }, (_, i) => this.solve({ row: a.row, t: a.t + ((z.t - a.t) * i) / n }).r[m]), lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(1e-3, (hi - lo) * 0.08), x = (i: number) => w / 2 + ((W - w) * i) / n, y = (v: number) => y0 + 52 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 48;
			c.fillStyle = "#f1f3f5"; c.fillRect(0, y0, W, 54); c.strokeStyle = "#1864ab"; c.lineWidth = 1.5; c.beginPath(); vals.forEach((v, i) => (i ? c.lineTo(x(i), y(v)) : c.moveTo(x(i), y(v)))); c.stroke(); c.fillStyle = "#111"; c.font = "11.5px system-ui"; c.fillText(`${NAMES[m]}  ${lo.toFixed(1)} to ${hi.toFixed(1)}`, 6, y0 + 12);
		});
		return res;
	}
	/** Every athlete, every `step` seconds, read off without drawing. */
	moments(step: number, from = 12, to = this.film.length - 2): Moment[] {
		const out: Moment[] = []; for (let t = from; t < to; t += step) for (let row = 0; row < this.film.players.length; row++) { const p = this.solve({ row, t: +t.toFixed(2) }); out.push({ row, t: +t.toFixed(2), action: actionAt(this.film, row, t), manner: p.manner, r: p.r }); } return out;
	}
	/** The hardest jerks of a joint relative to its body, m/s2, from windows spread over the match: where the film is wrong rather than quick. */
	snaps(every = 7.3): { row: number; t: number; joint: string; a: number; action: string }[] {
		const J: [string, number][] = [["head", B.head], ["handL", B.handL], ["handR", B.handR], ["elbowL", B.larmL], ["elbowR", B.larmR], ["kneeL", B.calfL], ["kneeR", B.calfR], ["footL", B.footL], ["footR", B.footR]], h = 0.02, n = 70, out: ReturnType<Lab["snaps"]> = [], F = this.film;
		for (let t0 = 12; t0 < F.length - 3; t0 += every) for (let row = 0; row < F.players.length; row++) { if (this.tracks.all[row].seated(t0) > 0.5 || F.sceneEnd(t0) < t0 + n * h) continue; const K = this.tracks.all[row], hist: number[][][] = [];
			for (let i = 0; i < n; i++) { const t = t0 + i * h; this.motion.pose(row, t); const x = K.px(t), z = K.pz(t); hist.push(J.map(([, b]) => { const p = this.rigs[row].getP(b); return [p[0] - x, p[1], p[2] - z]; })); }
			J.forEach(([joint], j) => { let a = 0, at = 0; for (let i = 1; i < n - 1; i++) { const q = Math.hypot(...[0, 1, 2].map((k) => hist[i - 1][j][k] - 2 * hist[i][j][k] + hist[i + 1][j][k])) / h / h; if (q > a) { a = q; at = t0 + i * h; } } out.push({ row, t: +at.toFixed(2), joint, a, action: actionAt(F, row, at) }); }); }
		return out.sort((p, q) => q.a - p.a);
	}
	clips(): string[] { return Object.keys(this.asset.clips); }
}
const v2 = (r: Rig, b: number, o: [number, number, number]): number[] => { const d = q4.rot(r.getG(b), o), p = r.getP(b); return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]; };

const query = new URLSearchParams(location.search), root = document.getElementById("lab")!; document.body.style.cssText = "margin:0;font:14px system-ui;background:#fff;color:#111";
const boot = async (): Promise<void> => {
	const lab = new Lab(await loadAsset("athlete.bin")); await lab.load(query.get("seed") ?? "gyre", +(query.get("home") ?? 0), +(query.get("away") ?? 1)); Object.assign(window, { LAB: lab });
	const el = <K extends keyof HTMLElementTagNameMap>(k: K, p: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] => Object.assign(document.createElement(k), p), bar = el("form"), who = el("select"), time = el("input", { type: "range", min: "0", max: String(lab.film.length), step: "0.01", value: query.get("t") ?? "60" }), said = el("output"), play = el("button", { type: "button", textContent: "Play" }), slow = el("select"), bones = el("input", { type: "checkbox", checked: true }), body = el("input", { type: "checkbox", checked: true });
	const label = (t: string, e: HTMLElement): HTMLElement => { const l = el("label"); l.append(t, " ", e); return l; }; bar.style.cssText = "display:flex;flex-wrap:wrap;gap:14px;align-items:center;padding:12px"; time.style.width = "min(520px,60vw)";
	for (let i = 0; i < ACTORS; i++) if (i < lab.names.length || i >= MAX_PLAYERS) who.append(el("option", { value: String(i), textContent: lab.names[i] ?? `Official ${i - MAX_PLAYERS + 1}` })); who.value = query.get("row") ?? "0"; for (const s of ["1", "0.25", "0.1"]) slow.append(el("option", { value: s, textContent: s === "1" ? "Full speed" : `${+s * 100}% speed` }));
	bar.append(label("Athlete", who), label("Time", time), said, play, slow, label("Skeleton", bones), label("Body", body)); lab.canvas.style.cssText = "display:block;max-width:100%"; root.append(bar, lab.canvas);
	let run = false, was = 0; const draw = (): void => { said.value = `${(+time.value).toFixed(2)} s`; lab.sheet({ specs: [{ row: +who.value, t: +time.value }], views: ["left"], cell: [560, 640], skeleton: bones.checked, body: body.checked }); };
	const step = (now: number): void => { if (!run) return; time.value = String(+time.value + ((now - was) / 1000) * +slow.value); was = now; draw(); requestAnimationFrame(step); };
	play.onclick = () => { run = !run; play.textContent = run ? "Pause" : "Play"; was = performance.now(); if (run) requestAnimationFrame(step); }; bar.oninput = draw; bar.onsubmit = (e) => e.preventDefault(); draw(); document.documentElement.dataset.ready = "1";
};
boot().catch((e: Error) => { root.textContent = `The lab could not open: ${e.message}`; });
