import "@fontsource-variable/archivo/wdth.css";
import "./ui/style.css";
import * as THREE from "three";
import { loadAsset } from "./athlete/asset";
import type { CamId, Lens } from "./camera/lenses";
import { Calls } from "./film/calls";
import { exhibition, type MatchSetup } from "./film/setup";
import { G } from "./film/record";
import { Sound } from "./audio/sound";
import { CLUBS } from "./league/clubs";
import { NIGHT, CHANGE, TOUR } from "./cosmic/tour";
import { BOARDS, Reel, REEL, type Now, type Script } from "./led/reel";
import { Broadcast } from "./play";
import { QUALITY, Stage } from "./render/stage";
import { CAMS, Dock, SPEEDS } from "./ui/dock";
import { flag, h } from "./ui/dom";
import { Hud } from "./ui/hud";
import { Season } from "./ui/season";
import { World } from "./world";

const app = document.getElementById("app")!, canvas = h("canvas.pic"), query = new URLSearchParams(location.search); app.append(canvas);
const prefs = { quality: "auto", volume: 0.7, captions: true, voice: false, cosmic: false, music: true, ...JSON.parse(localStorage.getItem("gyre.prefs") ?? "{}") } as { quality: string; volume: number; captions: boolean; voice: boolean; cosmic: boolean; music: boolean }, keep = (): void => localStorage.setItem("gyre.prefs", JSON.stringify(prefs));
type Level = keyof typeof QUALITY; const forced = query.get("q") as Level | null; let level: Level = forced ?? (prefs.quality === "auto" ? "high" : (prefs.quality as Level));
const boot = async (): Promise<void> => {
	const splash = h("div.wait.on", { role: "status" }, h("i"), "Opening the hall"); app.append(splash); await Promise.all([document.fonts.load("800 40px 'Archivo Variable'"), document.fonts.load("500 20px 'Archivo Variable'")]);
	const stage = new Stage(canvas, QUALITY[level]), world = new World(stage, await loadAsset("athlete.bin")), sound = new Sound(); await world.boards.ready; const tier = (l: Level): void => { world.boards.solid = l !== "low"; world.boards.pictures = l !== "low"; }; tier(level); sound.voice = prefs.voice; splash.remove();
	if (query.has("cosmic")) prefs.cosmic = query.get("cosmic") !== "0"; world.dark = prefs.cosmic ? 1 : 0; let lift = "", neon = false; let B: Broadcast | null = null, hud: Hud | null = null, dock: Dock | null = null, stats = false, card: HTMLElement | null = null, cardRow = -1, front: HTMLElement | null = null, ending: HTMLElement | null = null, calls: Calls | null = null, onEnd: (() => void) | null = null, leaveTo: () => void = () => home(); let reel: Reel | null = null, note: HTMLElement | null = null, noted = -1;

	const close = (): void => { for (const e of [hud?.el, dock?.el, card, ending, front, note]) e?.remove(); B = null; reel = null; note = null; noted = -1; stage.fade = 1; hud = null; dock = null; card = null; ending = null; front = null; stats = false; world.unload(); sound.hush(); };
	/** Throw the switch. The room takes its three seconds over it; nothing about the match changes. */
	const lights = (on = !prefs.cosmic): void => { prefs.cosmic = on; keep(); sound.start(); sound.setVolume(prefs.volume); }, music = (): void => { prefs.music = !prefs.music; sound.start(); keep(); };
	/** The graphics are printed in the shirts' colours, so when the shirts change they are set again. */
	const reset = (): void => { neon = world.lit; flag(app, "cosmic", neon); if (hud && world.night && calls) { const was = hud; hud = new Hud(world.night, calls); hud.captions = was.captions; hud.shown = was.shown; was.el.replaceWith(hud.el); } };
	const watch = (setup: MatchSetup, back: () => void = home, finished: (() => void) | null = null): Broadcast => {
		close(); leaveTo = back; onEnd = finished; const N = world.load(setup); B = new Broadcast(N); calls = new Calls(N.film, N.home.name, N.away.name); hud = new Hud(N, calls); hud.captions = prefs.captions; app.append(hud.el);
		dock = new Dock(B, { leave: () => leaveTo(), stats: () => { stats = !stats; }, sound: () => { sound.start(); sound.setVolume(sound.volume ? 0 : 0.7); prefs.volume = sound.volume; keep(); }, volume: (v) => { sound.start(); sound.setVolume(v); prefs.volume = v; keep(); }, voice: () => { sound.start(); sound.voice = prefs.voice = !prefs.voice; if (!prefs.voice) sound.hush(); keep(); }, captions: () => { hud!.captions = prefs.captions = !prefs.captions; keep(); }, graphics: () => { hud!.shown = !hud!.shown; }, cosmic: () => lights(), music, quality: (v) => { prefs.quality = v; keep(); if (v !== "auto") setLevel(v as Level); }, state: () => ({ cosmic: prefs.cosmic, music: prefs.music, stats, sound: sound.on, voice: prefs.voice, captions: prefs.captions, graphics: hud!.shown, quality: prefs.quality, volume: prefs.volume }) }); app.append(dock.el);
		world.onGrow = () => { B?.grow(); if (N.film.done && onEnd) { const f = onEnd; onEnd = null; f(); } if (N.error) { close(); fail(`The match could not be played: ${N.error}`); } };
		let said = -1; B.onCross = (a, b) => { sound.cross(world, a, b); if (!sound.voice || B!.speed !== 1) return; const L = calls!.get(); for (let i = L.length - 1; i >= 0 && L[i].t > a - 0.01; i--) if (L[i].t <= b && L[i].e.index > said) { said = L[i].e.index; sound.say(L[i].text, ["score", "shot", "matchEnd", "turnEnd"].includes(L[i].e.kind)); break; } };
		sound.start(); sound.setVolume(prefs.volume); return B;
	};
	/** A tour, over a match of its own: the boards by themselves, or a cosmic night from the lights going out. */
	const showcase = (script: Script = BOARDS, m = REEL): void => {
		close(); const N = world.load(exhibition(m.seed, m.home, m.away)); reel = new Reel(N.film, script); note = h("div.reel", null, h("div.say", { role: "status" }, h("b"), h("span")), h("div.keys", null, h("button", { onclick: () => reel?.skip(-1) }, "Back"), h("button", { onclick: () => reel?.skip(1) }, "Next"), h("button", { onclick: () => home() }, "Leave"))); app.append(note);
		world.onGrow = () => { if (N.error) { close(); fail(`The match could not be played: ${N.error}`); } }; sound.start(); sound.setVolume(prefs.volume);
	};
	const aim = (l: Lens): void => { const c = stage.camera; c.position.set(...l.pos); c.up.set(...(l.up ?? [0, 1, 0])); c.near = l.near ?? 0.3; const wide = c.aspect < 1.45 ? Math.min(1.9, 1.45 / c.aspect) : 1; c.fov = Math.min(100, l.fov * wide); c.updateProjectionMatrix(); c.lookAt(...l.at); stage.focus = l.focus; stage.aperture = l.aperture; };
	const reelFrame = (n: Now, now: number): void => { aim(n.lens); stage.fade = n.fade; world.keep.haze(true); world.house = n.house; world.dark = n.dark; world.cosmic.beams(true); world.show(n.t, now); if (note && noted !== n.index) { noted = n.index; const s = note.querySelector(".say")!; s.replaceChildren(h("b", null, n.shot.title), h("span", null, n.shot.line)); } note?.classList.toggle("on", n.u > 0.7 && n.u < n.shot.dur - 0.5); };
	const setLevel = (l: Level): void => { if (l === level) return; level = l; stage.setQuality(QUALITY[l]); tier(l); };
	const fail = (m: string): void => { home(); front?.querySelector(".panel")?.prepend(h("div.err", { role: "alert" }, m)); };
	let season: Season | null = null;
	const office = (): void => { close(); season ??= new Season({ home: () => { season?.el.remove(); home(); }, watch: (setup, back) => { season!.el.remove(); watch(setup, () => { close(); back(); }); } }); app.append(season.el); void season.start(); };
	const home = (): void => {
		close(); const a = Math.floor(Math.random() * CLUBS.length), pick = (label: string, i: number) => { const sw = h("div.sw"), s = h("select", null, ...CLUBS.map((c, k) => h("option", { value: k, selected: k === i }, c.name))), paint = () => { const k = CLUBS[+s.value].kit; sw.style.cssText = `--a:${k.a};--b:${k.b}`; }; s.onchange = paint; paint(); return { s, el: h("div.pick", null, sw, h("label", null, label, s)) }; }, H = pick("Home", a), A = pick("Visitors", (a + 5) % CLUBS.length);
		const seed = h("input", { type: "text", value: Math.random().toString(36).slice(2, 8), spellcheck: false }), hall = h("select", null, h("option", { value: "earth" }, "Standard hall"), h("option", { value: "moon" }, "Lunar gravity"), h("option", { value: "fast" }, "Keep at double speed"), h("option", { value: "spout" }, "Raised Spout")), lamps = h("select", { onchange: () => lights(lamps.value === "cosmic") }, h("option", { value: "house" }, "House lights"), h("option", { value: "cosmic", selected: prefs.cosmic }, "Cosmic night")) as HTMLSelectElement;
		const go = () => { if (H.s.value === A.s.value) { A.s.value = String((+H.s.value + 1) % CLUBS.length); A.s.dispatchEvent(new Event("change")); } watch(exhibition(seed.value.trim() || "gyre", +H.s.value, +A.s.value, hall.value === "moon" ? { gravityMps2: 1.62 } : hall.value === "fast" ? { rotationRpm: 2 } : hall.value === "spout" ? { spoutElevationDeg: 35, spoutSpeedMps: 6 } : {})); };
		front = h("main.front", null, h("form.panel", { onsubmit: (e: Event) => { e.preventDefault(); go(); } }, h("h1", null, "Gyre"), h("p", null, "Seven a side, hands only, around a goal that never stops turning."), H.el, A.el, h("div.two", null, h("label", null, "Conditions", hall), h("label", null, "Lights", lamps)), h("label", null, "Match code", seed), h("button.big.go", { type: "submit" }, "Watch the match"), h("small", null, "The same code and clubs always play the same match."), h("button.club-link", { type: "button", onclick: () => showcase(TOUR, NIGHT) }, "Cosmic night", h("small", null, "House lights off, blacklight on: a tour, with music.")), h("button.club-link", { type: "button", onclick: () => showcase() }, "See the boards", h("small", null, "A tour of the hall's LED boards, over a real match.")), h("button.club-link", { type: "button", onclick: office }, "Run a club", h("small", null, "Pick the seven, set the tactics, trade, draft, and watch your fixtures live.")))); app.append(front);
	};
	window.addEventListener("pointermove", () => dock?.wake()); addEventListener("pointerdown", () => { dock?.wake(); });
	canvas.addEventListener("click", (e) => {
		if (!B || !world.night) return; if (B.phase === "intro" || B.phase === "break" || B.replay) { B.skip(); return; } const r = canvas.getBoundingClientRect(), v = new THREE.Vector3(); let best = -1, d = 60; world.night.players.forEach((_, i) => { const p = world.poses[i]; if (!p || !world.night!.film.visible(i, B!.air)) return; v.set(p.head[0], p.head[1] - 0.5, p.head[2]).project(stage.camera); if (v.z > 1) return; const q = Math.hypot(((v.x + 1) / 2) * r.width - (e.clientX - r.left), ((1 - v.y) / 2) * r.height - (e.clientY - r.top)); if (q < d) { d = q; best = i; } }); select(best);
	});
	const select = (r: number): void => { cardRow = r; if (r < 0) { card?.remove(); card = null; if (B?.cam === "follow") B.setCam("auto"); } else if (B) { B.subject = r; if (B.cam === "follow") B.setCam("follow", r); } };
	const cycle = (d: number): void => { const N = world.night; if (!N || !B) return; let r = Math.max(0, cardRow); for (let i = 0; i < 24; i++) { r = (r + d + N.players.length) % N.players.length; if (N.film.visible(r, B.t)) break; } select(r); B.setCam("follow", r); };
	window.addEventListener("keydown", (e) => {
		if (reel && !e.metaKey && !e.ctrlKey && !e.altKey) { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) reel.skip(d); else if (e.key === "Escape") home(); return; }
		if (!B || (e.target as HTMLElement).matches?.("input[type=text],select") || e.metaKey || e.ctrlKey || e.altKey) return; dock?.wake(); const k = e.key.toLowerCase();
		if (k === " ") { if ((e.target as HTMLElement).tagName === "BUTTON") return; if (B.phase === "intro" || B.phase === "break" || B.replay) B.skip(); else B.paused = !B.paused; } else if (k === "arrowleft") B.seek(B.t - (e.shiftKey ? 60 : 10)); else if (k === "arrowright") B.seek(B.t + (e.shiftKey ? 60 : 10)); else if (k === "arrowup" || k === "arrowdown") { const i = SPEEDS.indexOf(B.speed) + (k === "arrowup" ? 1 : -1); B.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i))]; } else if (k === "r") B.again(); else if (k === "s") stats = !stats; else if (k === "c") { hud!.captions = prefs.captions = !prefs.captions; keep(); } else if (k === "g") hud!.shown = !hud!.shown; else if (k === "v") { sound.voice = prefs.voice = !prefs.voice; if (!prefs.voice) sound.hush(); keep(); } else if (k === "l") lights(); else if (k === "b") music(); else if (k === "m") sound.setVolume(sound.volume ? 0 : prefs.volume || 0.7); else if (k === "f") void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); else if (k === "]" || k === "[") cycle(k === "]" ? 1 : -1); else if (k >= "1" && k <= "8") B.setCam(CAMS[+k - 1][0] as CamId | "auto"); else if (k === "escape") { select(-1); stats = false; } else return; e.preventDefault();
	});
	window.addEventListener("visibilitychange", () => { if (document.hidden) sound.setVolume(0); else sound.setVolume(prefs.volume); });

	const frame = (dt: number, now: number): void => {
		const c = stage.camera; if (!reel) { const to = prefs.cosmic ? 1 : 0; world.dark = live ? world.dark + Math.max(-dt / CHANGE, Math.min(dt / CHANGE, to - world.dark)) : to; }
		if (B && hud && dock) {
			B.tick(dt); const { lens, cue } = B.lens(); aim(lens); world.keep.haze(cue.cam !== "keep"); world.cosmic.beams(cue.cam !== "keep"); world.house = { phase: B.replay ? "live" : B.phase, u: B.phaseT }; world.show(B.air, now);
			hud.update(B, stats ? "stats" : null); dock.update(); flag(app, "docked", dock.awake); if (dock.awake) { const d = `${dock.el.offsetHeight}px`; if (d !== lift) app.style.setProperty("--dock", (lift = d)); } const m = world.night && world.night.film.frames > 2 ? world.mood(B.air) : { home: 0.1, away: 0.1, all: 0.1 }; sound.mood(m, !!B.replay, B.paused);
			if (cardRow >= 0) { const n = hud.card(cardRow); if (card) { if (card.innerHTML !== n.innerHTML) card.replaceWith((card = n)); } else app.append((card = n)); }
			if (B.phase === "end" && !ending) { ending = h("div.endbar", null, h("button.big", { onclick: () => { ending?.remove(); ending = null; B!.show = "key"; B!.phase = "live"; B!.t = 0; } }, "Watch the key moments"), h("button.big.alt", { onclick: () => leaveTo() }, "Leave the hall")); app.append(ending); } else if (B.phase !== "end" && ending) { ending.remove(); ending = null; }
		} else if (reel && world.night && world.night.film.frames > 2) { const was = reel.at(reel.time), n = reel.tick(dt); if (n.index === was.index && n.t > was.t) sound.cross(world, was.t, n.t); reelFrame(n, now); sound.mood(n.house.phase === "live" ? world.mood(n.t) : { home: 0.5, away: 0.3, all: 0.4 }, false, false);
		} else { const a = now * 0.03; c.position.set(Math.sin(a) * 24, 8.2, Math.cos(a) * 24); c.up.set(0, 1, 0); c.near = 0.3; c.fov = 46; const off = innerWidth > 900 ? 0.2 : 0; c.updateProjectionMatrix(); c.lookAt(-Math.cos(a) * off * 24, 3.4, Math.sin(a) * off * 24); stage.aperture = 0; world.idle(now); sound.mood({ home: 0.1, away: 0.1, all: 0.05 }, false, true); }
		if (world.lit !== neon) reset(); const desk = world.cosmic.desk; sound.band(prefs.music && world.lit && !!desk, desk?.clock ?? 0, dt, desk?.energy ?? 0, B || reel ? 1 : 0.6);
		stage.render(now);
	};
	let last = performance.now(), slow = 0, n = 0, live = !query.has("still");
	const loop = (now: number): void => { if (live) { const dt = (now - last) / 1000; last = now; if (prefs.quality === "auto" && !forced && !document.hidden && dt < 0.25) { n++; if (dt > 0.0225) slow++; if (n >= 120) { if (slow > 70 && level !== "low") setLevel(level === "high" ? "medium" : "low"); n = slow = 0; } } frame(dt, now / 1000); } requestAnimationFrame(loop); };
	requestAnimationFrame(loop);
	if (query.get("reel") === "cosmic") showcase(TOUR, NIGHT); else if (query.has("reel")) showcase(); else if (query.has("seed")) watch(exhibition(query.get("seed")!, +(query.get("home") ?? 0), +(query.get("away") ?? 1))); else home();
	(window as any).G = { get B() { return B; }, sound, lights, tour: () => showcase(TOUR, NIGHT), get night() { return world.night; }, world, stage, frame, watch, home, showcase, get reel() { return reel; }, reelAt(T: number) { live = false; const n = reel!.at(T); reelFrame(n, n.t); stage.fade = 1; stage.render(n.t); return n.shot.title; }, K: G, stop: () => { live = false; }, go(t: number, cam?: CamId, subject?: number) { live = false; B!.phase = "live"; B!.replay = null; B!.wipe = null; B!.paused = false; B!.t = t; B!.setCam(cam ?? "auto", subject); frame(0, t); return B!.lens().cue.cam; } };
};
boot().catch((e) => { app.append(h("div.err", { role: "alert", style: "position:absolute;left:24px;top:24px;max-width:60ch" }, `The hall could not open: ${e instanceof Error ? e.message : String(e)}. Gyre needs a browser with WebGL 2.`)); throw e; });
