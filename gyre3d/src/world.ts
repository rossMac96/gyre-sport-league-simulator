/** The hall with a match in it. `show(t)` draws film second t; nothing here remembers the frame before. */
import * as THREE from "three";
import type { AthleteAsset } from "./athlete/asset";
import { lookOf, type Kit, type Look } from "./athlete/look";
import { Motion, type Pose } from "./athlete/motion";
import { Rig } from "./athlete/rig";
import { Squad } from "./athlete/squad";
import { Lenses } from "./camera/lenses";
import { clamp, Film, seek, smooth } from "./film/film";
import FilmWorker from "./film/film.worker?worker";
import { DT, G, MAX_PLAYERS, rosterOf, type Chunk, type FilmPlayer, type Flight } from "./film/record";
import type { MatchSetup } from "./film/setup";
import { Tally } from "./film/tally";
import { ACTORS, ARBITER, Tracks } from "./film/tracks";
import { clubFor, kitsFor, OFFICIAL, type Club } from "./league/clubs";
import { Boards } from "./led/boards";
import { houseAt, idleShow, showAt, type House, type Names, type Show } from "./led/show";
import type { Stage } from "./render/stage";
import { Cosmic, cosmicUniforms } from "./cosmic/cosmic";
import { glowKits } from "./cosmic/palette";
import { Ball } from "./venue/ball";
import { Floor } from "./venue/floor";
import { Hall } from "./venue/hall";
import { Keep } from "./venue/keep";

export interface Night { setup: MatchSetup; film: Film; tracks: Tracks; motion: Motion; rigs: Rig[]; players: FilmPlayer[]; looks: Look[]; home: Club; away: Club; /** What the two sides are seen in: `wear.day`, or `wear.cosmic` under ultraviolet. */ kits: [Kit, Kit]; wear: { day: [Kit, Kit]; cosmic: [Kit, Kit] }; names: Names; error: string | null }
const Q = new THREE.Quaternion(), AX = new THREE.Vector3();
export const clockText = (s: number): string => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
export const turnText = (n: number): string => (n <= 3 ? `Turn ${n}` : n === 4 ? "Sudden Turn" : "Shootout");

export class World {
	readonly squad: Squad; readonly hall: Hall; readonly keep: Keep; readonly floor: Floor; readonly ball = new Ball(); readonly boards: Boards;
	/** Where the evening is outside the film: the boards and the house lights follow it. */
	house: House = { phase: "live", u: 0 };
	/** From house lights (0) to cosmic (1). What lies between is the changeover, and takes about three seconds. */
	dark = 0; readonly cosmic: Cosmic; private dressed = false; private readonly rooms: THREE.Texture[] = [];
	/** Set to put a show on the boards that no match asked for. */
	cue: Show | null = null;
	night: Night | null = null; readonly poses: (Pose | null)[] = new Array(ACTORS).fill(null); readonly ballAt = new THREE.Vector3(0, 1, 0);
	private worker: Worker | null = null; private release: { f: Flight; off: THREE.Vector3 } | null = null; private pictures: Lenses | null = null; private readonly picture = new THREE.PerspectiveCamera(30, 2.3, 0.3, 160); private tally: Tally | null = null; private fact = { slot: -1, text: "" }; onGrow: (() => void) | null = null;
	constructor(readonly stage: Stage, readonly asset: AthleteAsset) {
		this.boards = new Boards(stage.renderer); const glow = this.boards.glow, U = cosmicUniforms(); this.squad = new Squad(asset, glow); this.hall = new Hall(stage.quality.shadow, glow, U); this.keep = new Keep(stage.quality.shadow); this.floor = new Floor(stage, glow); this.cosmic = new Cosmic(U, { stage, hall: this.hall, keep: this.keep, floor: this.floor, squad: this.squad, ball: this.ball, glow });
		const S = stage.scene; S.background = new THREE.Color("#0a1118"); S.add(this.hall.group, this.boards.group, this.keep.group, this.floor.mesh, this.squad.group, this.ball.group, this.cosmic.group);
		// The room lights itself: one capture of the hall becomes everyone's ambient, and another of it under ultraviolet.
		this.squad.group.visible = false; this.ball.group.visible = false; const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.3, 90, rt); cc.position.set(0, 2.6, 6); S.add(cc); this.hall.crowd.mesh.visible = false; const pm = new THREE.PMREMGenerator(stage.renderer); for (const m of [0, 1]) { const l = this.cosmic.set(m, idleShow(0, 0), 1, null, null, null); this.hall.house(l.house, l.uv); this.cosmic.beams(false); cc.update(stage.renderer, S); this.rooms.push(pm.fromCubemap(rt.texture).texture); } this.cosmic.beams(true); this.hall.crowd.mesh.visible = true; S.remove(cc);
		S.environment = this.rooms[0]; S.environmentIntensity = 0.75; pm.dispose(); rt.dispose(); this.squad.group.visible = true; this.ball.group.visible = true;
	}
	load(setup: MatchSetup): Night {
		this.worker?.terminate(); const players = rosterOf(setup.request), home = clubFor(setup.request.home.name), away = clubFor(setup.request.away.name), kits = kitsFor(home, away), looks: Look[] = [], rigs: Rig[] = [];
		players.forEach((p, i) => { const l = lookOf(p.id, setup.heights[p.id] ?? 178, kits[p.side], p.number, i); looks.push(l); rigs.push(new Rig(this.asset, l.mix, l.scale)); this.squad.dress(this.rowOf(i, players), l, p.name.split(" ").slice(-1)[0]); });
		// Rows are fixed at twelve a side, so a short bench leaves gaps rather than shifting anyone.
		for (let k = 0; k < 3; k++) { const l = { ...lookOf(`official-${setup.request.matchId}-${k}`, 176 + k * 3, OFFICIAL, 0, ARBITER + k), boot: "#15191d" }; looks[ARBITER + k] = l; rigs[ARBITER + k] = new Rig(this.asset, l.mix, l.scale); this.squad.dress(ARBITER + k, l, ""); }
		for (let i = players.length; i < MAX_PLAYERS; i++) { rigs[i] = rigs[0]; looks[i] = looks[0]; }
		const film = new Film(players), tracks = new Tracks(film, rigs.map((r) => Math.abs(r.off[13][0]))), motion = new Motion(this.asset, film, tracks, rigs), night: Night = { setup, film, tracks, motion, rigs, players, looks, home, away, kits, wear: { day: kits, cosmic: glowKits(kits) }, names: { club: [home.name, away.name], abbrev: [home.abbrev, away.abbrev], who: (id) => players.find((p) => p.id === id) ?? { name: "", number: 0, side: 0 } }, error: null };
		this.night = night; this.release = null; this.pictures = new Lenses(film, tracks); this.tally = new Tally(film); this.fact = { slot: -1, text: "" }; this.hall.fixture(kits[0].a, kits[1].a); this.cosmic.fixture(night); this.dress(this.dressed);
		const w = this.worker = new FilmWorker(); w.onmessage = (e: MessageEvent<Chunk | { error: string }>) => { if (this.night !== night) return; if ("error" in e.data) night.error = e.data.error; else { film.add(e.data); tracks.extend(); motion.index(); } this.onGrow?.(); }; w.onerror = (e) => { night.error = e.message; this.onGrow?.(); };
		w.postMessage({ request: setup.request, rngState: setup.rngState }); return night;
	}
	/** Whether the ultraviolet has the room, which is when the graphics and the boards should change what they call each side. */
	get lit(): boolean { return this.dark > 0.33; }
	private dress(cosmic: boolean): void { this.dressed = cosmic; this.stage.scene.environment = this.rooms[cosmic ? 1 : 0]; const N = this.night; if (!N) return; N.kits = cosmic ? N.wear.cosmic : N.wear.day; this.boards.fixture(N.home, N.away, N.kits); }
	unload(): void { this.worker?.terminate(); this.worker = null; this.night = null; this.pictures = null; this.tally = null; this.cue = null; this.house = { phase: "live", u: 0 }; }
	private rowOf(i: number, _p: readonly FilmPlayer[]): number { return i; }

	/** How loud each side's people are: a pure function of what has happened and what is about to. */
	mood(t: number): { home: number; away: number; all: number } {
		const F = this.night!.film, out = [0.12, 0.10]; for (const e of F.eventsBetween(t - 9, t)) { const u = t - e.film; if (e.kind === "score") { const s = e.side === "home" ? 0 : 1; out[s] = Math.max(out[s], (0.80 + 0.12 * e.points) * (1 - smooth(2.2, 7.5, u)) * smooth(0, 0.35, u)); out[1 - s] *= 0.6; } else if (e.kind === "shot") { const s = e.side === "home" ? 0 : 1; out[s] = Math.max(out[s], 0.42 * (1 - smooth(0.4, 2.4, u))); out[1 - s] = Math.max(out[1 - s], (e.outcome.startsWith("blocked") ? 0.55 : 0.34) * (1 - smooth(0.6, 3, u))); } else if (e.kind === "turnover" || (e.kind === "foul" && e.class === "major")) { const s = e.side === "home" ? 1 : 0; out[s] = Math.max(out[s], 0.36 * (1 - smooth(0.5, 3, u))); } else if (e.kind === "matchEnd") out[e.winner === "home" ? 0 : 1] = 1; }
		const last = F.events[F.events.length - 1]; if (last?.kind === "matchEnd" && t > last.film) out[last.winner === "home" ? 0 : 1] = 1;
		const f = F.flightAt(t); if (f?.purpose === "shot") { const s = F.players[f.by]?.side ?? 0; out[s] = Math.max(out[s], 0.40 * smooth(0, 0.25, t - f.start)); }
		return { home: out[0], away: out[1], all: Math.max(out[0], out[1]) * 0.62 };
	}
	/** Scores light the Halo: white on the sensor, then the club's colour once the Arbiter has signalled (4.2). */
	flash(t: number): { k: number; col: THREE.Color } { const N = this.night!; for (const e of N.film.eventsBetween(t - 2.4, t).reverse()) if (e.kind === "score") { const u = t - e.film, k = u < 0.35 ? 1 : 0.75 * (0.6 + 0.4 * Math.cos(u * 14)) * (1 - smooth(1.4, 2.4, u)); return { k, col: new THREE.Color(u < 0.35 ? "#ffffff" : N.kits[e.side === "home" ? 0 : 1].a).lerp(new THREE.Color("#fff"), 0.12) }; } return { k: 0, col: new THREE.Color("#fff") }; }

	show(t: number, real: number): void {
		const N = this.night, cam = this.stage.camera; if (!N || N.film.frames < 2) { this.idle(real); return; }
		const F = N.film; t = clamp(t, 0, F.length); const eye = cam.position, drawn: number[] = [], carrier = F.step(t, G.ball) === 0 ? F.step(t, G.carrier) : -1; let held: THREE.Vector3 | null = null;
		for (let r = 0; r < ACTORS; r++) { if (r < MAX_PLAYERS && r >= N.players.length) continue; const pose = N.motion.pose(r, t); this.poses[r] = pose; N.rigs[r].write(this.squad.rows, this.squad.boneOffset(r)); drawn.push(r); if (r < MAX_PLAYERS) this.squad.setBand(r, F.flag(r, t, 4), clamp(F.val(r, t, 4, 30000) * 1.8), (N.tracks.all[r].px(t) * 0.8 + N.tracks.all[r].pz(t) * 0.6) * 0.9 + 40); if (r === carrier && pose.ball) held = new THREE.Vector3(...pose.ball); }
		const tan = Math.tan((cam.fov * Math.PI) / 360); this.squad.commit(drawn, (r) => { const h = this.poses[r]!.head; return 0.9 / (Math.hypot(h[0] - eye.x, h[1] - eye.y, h[2] - eye.z) * tan); });
		// ---- ball ----
		const raw = (u: number): THREE.Vector3 => { const b = F.ball(u); return new THREE.Vector3(b.x, b.h, -b.y); }, fl = F.flightAt(t); let vis = F.ball(t).visible, p = held ?? raw(t), heat = 0, path: THREE.Vector3[] | null = null; Q.identity();
		if (fl && !held) {
			if (this.release?.f !== fl) { let off = new THREE.Vector3(); if (fl.by >= 0 && !fl.leg && fl.purpose !== "rebound") { const q = N.motion.pose(fl.by, fl.start - 0.004); if (q.ball) off = new THREE.Vector3(...q.ball).sub(raw(fl.start)); if (off.length() > 1.4) off.set(0, 0, 0); } this.release = { f: fl, off }; }
			const off = this.release.off, dur = Math.min(0.34, (fl.end - fl.start) * 0.7), place = (u: number): THREE.Vector3 => raw(u).addScaledVector(off, 1 - smooth(0, dur, u - fl.start)); p = place(t); const a = F.air(t); const v = a ? Math.hypot(a.vx, a.vy, a.vz) : 0;
			heat = smooth(7, 13, v) * (fl.purpose === "shot" ? 1 : 0.35); path = Array.from({ length: Ball.N }, (_, i) => place(Math.max(fl.start, t - i * 0.011))); if (a) { AX.set(a.vy, 0, a.vx).normalize(); Q.setFromAxisAngle(AX, (t - fl.start) * v * (fl.purpose === "rebound" ? 6 : -4)); }
		} else if (!held && F.step(t, G.ball) === 2) { const v0 = raw(t - DT), d = p.clone().sub(v0); AX.set(d.z, 0, -d.x).normalize(); if (AX.lengthSq() > 0.5) Q.setFromAxisAngle(AX, (Math.hypot(p.x, p.z) / 0.09) % (Math.PI * 2)); }
		if (vis) this.ballAt.copy(p); this.ball.set(p, Q, vis, path, heat, eye);
		// ---- hall ----
		const h = (F.num(t, G.heading) * Math.PI) / 180, fsh = this.flash(t), live = F.step(t, G.phase) === 2 ? 0.25 : 1, dir = F.step(t, G.dir); this.keep.set(h, dir, real, fsh.k, fsh.col, live);
		const fu = this.floor.uniforms, hh = ((h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); fu.uHead.value = hh; fu.uFlash.value = fsh.k; fu.uFlashCol.value.copy(fsh.col); fu.uCone.value = live; const lu = this.hall.ledU; lu.uHead.value = hh; lu.uFlash.value = fsh.k; lu.uCol.value.copy(fsh.col); lu.uOn.value = live;
		const m = this.mood(t), cu = this.hall.crowd.uniforms; cu.uT.value = real % 3600; cu.uHome.value = m.home; cu.uAway.value = m.away; cu.uAll.value = m.all; cu.uBall.value.copy(this.ballAt); cu.uEye.value.copy(eye);
		this.light(this.cue ?? showAt(F, t, this.house, N.names, [m.home, m.away], [this.factAt(t)]), houseAt(this.house), t);
	}
	/** A line of the match so far for the fascia. It is worked out once for each sixteen seconds of film, as it stood when they began. */
	private factAt(t: number): string {
		const N = this.night!, slot = Math.floor(t / 16); if (slot === this.fact.slot || !this.tally) return this.fact.text; const { side, held, who } = this.tally.to(slot * 16), all = held[0] + held[1], s = slot % 2 as 0 | 1, name = N.names.club[s], L = side[s], most = held[1] > held[0] ? 1 : 0;
		const top = [...who].sort((a, b) => b[1].pts - a[1].pts)[0], best = top && top[1].pts > 0 ? N.names.who(top[0]) : null; const lines = [all > 20 ? `${N.names.club[most]} ${Math.round((100 * held[most]) / all)}% OF THE BALL` : "", L.pass > 5 ? `${name} ${L.passOk} OF ${L.pass} PASSES` : "", best ? `${best.name} ${top[1].pts} ${top[1].pts === 1 ? "POINT" : "POINTS"}` : "", L.blk ? `${name} ${L.blk} ${L.blk === 1 ? "BLOCK" : "BLOCKS"}` : ""].filter(Boolean);
		this.fact = { slot, text: (lines.length ? lines[Math.floor(slot / 4) % lines.length] : "SEVEN A SIDE, ONE WINDOW").toUpperCase() }; return this.fact.text;
	}
	/** Paint the boards, and first the crown's pictures if anybody can see them. They come from a camera of their own. */
	private light(show: Show, house: number, t: number | null): void {
		if (this.lit !== this.dressed) this.dress(this.lit); const S = this.stage, cam = S.camera, l = this.cosmic.set(this.dark, show, house, this.night, t, t !== null && this.ball.mesh.visible ? this.ballAt : null), c = this.dark > 0 ? Math.max(l.uv, 1 - l.house) : 0; house = l.house;
		this.hall.house(house, l.uv); S.cosmic(l.uv); this.boards.cosmic = c; S.scene.environmentIntensity = 0.75 * (0.10 + 0.90 * house) * (1 - l.uv) + 0.42 * l.uv; const feed = t !== null && !!this.pictures && this.boards.pictures && this.house.phase === "live" && this.boards.sees(cam); if (feed) this.point(t);
		this.boards.paint(show, cam, house, feed); if (feed) this.shoot();
	}
	/** The long lens on play, and the scorer's face once a score is given. */
	private point(t: number): void {
		const F = this.night!.film, i = seek(F.events, t, (e) => e.film), e = F.events.slice(Math.max(0, i - 12), i + 1).reverse().find((x) => x.kind === "score" && t - x.film > 1.9 && t - x.film < 6.5), r = e?.kind === "score" ? F.players.findIndex((p) => p.id === e.player) : -1, L = this.pictures!.at(r >= 0 ? { cam: "iso", start: e!.film + 1.9, subject: r } : { cam: "tight", start: 0 }, t), c = this.picture; c.position.set(...L.pos); c.near = L.near ?? 0.3; c.fov = L.fov * 0.8; c.updateProjectionMatrix(); c.lookAt(...L.at); c.updateMatrixWorld();
	}
	/** Taken after the boards are painted, so the pictures are a frame old, as they are in any hall. */
	private shoot(): void { const R = this.stage.renderer, was = R.getRenderTarget(), auto = R.shadowMap.autoUpdate, U = this.floor.uniforms; this.boards.group.children.forEach((o) => { if (o.name === "led-crown" || o.name === "led-oculus") o.visible = false; }); U.uMirrorOn.value = 0; R.shadowMap.autoUpdate = false; R.setRenderTarget(this.boards.feed); R.clear(); R.render(this.stage.scene, this.picture); R.setRenderTarget(was); R.shadowMap.autoUpdate = auto; U.uMirrorOn.value = 1; this.boards.group.children.forEach((o) => { o.visible = true; }); }
	/** An empty hall between fixtures, the Keep still turning. */
	idle(real: number): void {
		this.squad.commit([], () => 0); this.ball.set(this.ballAt.set(0, -5, 0), Q.identity(), false, null, 0, this.stage.camera.position); const h = (real * 0.105) % (Math.PI * 2); this.keep.set(h, 1, real, 0, new THREE.Color("#fff"), 1); this.floor.uniforms.uHead.value = h; this.floor.uniforms.uFlash.value = 0; this.hall.ledU.uHead.value = h; this.hall.ledU.uFlash.value = 0; const cu = this.hall.crowd.uniforms; cu.uT.value = real; cu.uHome.value = cu.uAway.value = 0.1; cu.uAll.value = 0.08; cu.uEye.value.copy(this.stage.camera.position); cu.uBall.value.set(0, 1, 0);
		this.light(this.cue ?? idleShow(real, h), houseAt(this.house), null);
	}
}
