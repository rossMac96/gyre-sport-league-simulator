/** The viewer's own controls. They keep out of the picture until the pointer moves or a key is pressed. */
import type { CamId } from "../camera/lenses";
import { G } from "../film/record";
import type { Broadcast } from "../play";
import { clockText, turnText } from "../world";
import { flag, h, put } from "./dom";

export const CAMS: [CamId | "auto", string][] = [["auto", "Director"], ["main", "Gantry"], ["tight", "Tight"], ["cable", "Cable"], ["reverse", "Reverse"], ["keep", "In the Keep"], ["overhead", "Overhead"], ["follow", "Follow player"]];
export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
export interface DockHooks { leave(): void; stats(): void; sound(): void; voice(): void; captions(): void; graphics(): void; quality(v: string): void; volume(v: number): void; cosmic(): void; music(): void; state(): { cosmic: boolean; music: boolean; stats: boolean; sound: boolean; voice: boolean; captions: boolean; graphics: boolean; quality: string; volume: number } }
export class Dock {
	readonly el: HTMLElement; private readonly line = h("canvas"); private readonly head = h("i"); private readonly time = h("span.now"); private readonly play = h("button.play"); private readonly cams = h("select", { ariaLabel: "Camera" }); private readonly speed = h("select", { ariaLabel: "Speed" }); private readonly show = h("select", { ariaLabel: "How much to show" }); private readonly tog: [HTMLButtonElement, keyof ReturnType<DockHooks["state"]>][] = []; private until = 0; private drawn = "";
	constructor(readonly B: Broadcast, readonly hooks: DockHooks) {
		const b = (t: string, f: () => void, title = "") => h("button", { onclick: f, title, type: "button" }, t), track = h("div.track", { tabIndex: 0, role: "slider", ariaLabel: "Match position" }, this.line, this.head), seek = (e: PointerEvent) => { const r = track.getBoundingClientRect(); B.seek(((e.clientX - r.left) / r.width) * this.total()); };
		track.onpointerdown = (e) => { track.setPointerCapture(e.pointerId); seek(e); track.onpointermove = seek; }; track.onpointerup = () => { track.onpointermove = null; };
		for (const [id, n] of CAMS) this.cams.append(h("option", { value: id }, n)); this.cams.onchange = () => { B.setCam(this.cams.value as CamId | "auto"); this.cams.blur(); };
		for (const s of SPEEDS) this.speed.append(h("option", { value: s }, s === 1 ? "Normal speed" : `${s}x speed`)); this.speed.onchange = () => { B.speed = +this.speed.value; this.speed.blur(); }; this.show.append(h("option", { value: "full" }, "Whole match"), h("option", { value: "key" }, "Key moments")); this.show.onchange = () => { B.show = this.show.value as "full" | "key"; this.show.blur(); };
		this.play.type = "button"; this.play.onclick = () => { B.paused = !B.paused; }; const T = (n: string, k: keyof ReturnType<DockHooks["state"]>, f: () => void, title: string): HTMLButtonElement => { const e = b(n, f, title); this.tog.push([e, k]); return e; };
		const vol = h("input", { type: "range", min: "0", max: "1", step: "0.05", ariaLabel: "Volume", value: String(hooks.state().volume), oninput: (e: Event) => hooks.volume(+(e.target as HTMLInputElement).value) }), q = h("select", { ariaLabel: "Picture quality", onchange: (e: Event) => { hooks.quality((e.target as HTMLSelectElement).value); (e.target as HTMLElement).blur(); } }, ...[["auto", "Auto picture"], ["high", "High picture"], ["medium", "Medium picture"], ["low", "Low picture"]].map(([v, n]) => h("option", { value: v, selected: v === hooks.state().quality }, n)));
		this.el = h("div.dock", null, h("div.scrub", null, track, this.time), h("div.keys", null, h("div", null, this.play, b("Back 10 s", () => B.seek(B.t - 10), "Left arrow"), b("On 10 s", () => B.seek(B.t + 10), "Right arrow"), b("Replay", () => B.again(), "R"), this.speed, this.show), h("div", null, this.cams, T("Stats", "stats", hooks.stats, "S"), T("Captions", "captions", hooks.captions, "C"), T("Graphics", "graphics", hooks.graphics, "G"), T("Cosmic", "cosmic", hooks.cosmic, "L: house lights or blacklight"), T("Music", "music", hooks.music, "B"), T("Commentary", "voice", hooks.voice, "V"), T("Sound", "sound", hooks.sound, "M"), vol, q, b("Full screen", () => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); }, "F"), b("Leave", hooks.leave))));
	}
	private total(): number { const F = this.B.night.film; return F.done ? F.length : Math.max(2740, F.length); }
	wake(ms = 3200): void { this.until = performance.now() + ms; }
	get awake(): boolean { return performance.now() < this.until || this.B.paused || this.el.matches(":hover") || this.el.contains(document.activeElement) && document.activeElement!.matches(":focus-visible"); }
	update(): void {
		const B = this.B, F = B.night.film; flag(this.el, "on", this.awake); if (!this.awake || F.frames < 2) return; const t = B.t, T = this.total(); put(this.play, B.paused ? "Play" : "Pause"); put(this.time, `${turnText(F.step(t, G.turn))}  ${clockText(F.num(t, G.clock))}`); this.head.style.left = `${(100 * t) / T}%`; const S = this.hooks.state(); for (const [e, k] of this.tog) { flag(e, "sel", !!S[k]); e.ariaPressed = String(!!S[k]); if (k === "music") e.hidden = !S.cosmic; }
		if (document.activeElement !== this.cams) this.cams.value = B.cam; if (document.activeElement !== this.speed) this.speed.value = String(B.speed); if (document.activeElement !== this.show) this.show.value = B.show;
		const c = this.line, w = Math.round(c.clientWidth * devicePixelRatio), hh = Math.round(c.clientHeight * devicePixelRatio), key = `${w}:${Math.floor(t)}:${F.frames}`; if (key === this.drawn || !w) return; this.drawn = key; c.width = w; c.height = hh; const x = c.getContext("2d")!, X = (s: number): number => (s / T) * w; x.fillStyle = "rgba(255,255,255,.22)"; x.fillRect(0, hh * 0.38, w, hh * 0.24); x.fillStyle = "rgba(255,255,255,.35)"; x.fillRect(0, hh * 0.38, X(F.length), hh * 0.24); x.fillStyle = "#8cc6e7"; x.fillRect(0, hh * 0.38, X(t), hh * 0.24);
		// Only what has already been on air is marked, so the bar gives nothing away.
		for (const e of F.events) { if (e.film > B.seen) break; if (e.kind === "score") { x.fillStyle = B.night.kits[e.side === "home" ? 0 : 1].a; x.fillRect(X(e.film) - 1.5 * devicePixelRatio, 0, 3 * devicePixelRatio, hh); } else if (e.kind === "turnEnd") { x.fillStyle = "#fff"; x.fillRect(X(e.film), hh * 0.2, devicePixelRatio, hh * 0.6); } }
	}
}
