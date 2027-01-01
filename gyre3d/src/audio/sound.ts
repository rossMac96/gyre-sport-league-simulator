/** Every sound in the hall, made on the spot: crowd, whistle, hands on leather, boots on oak, the Keep's motor. */
import { Band } from "../cosmic/band";
import type { World } from "../world";

export class Sound {
	private ctx: AudioContext | null = null; private out!: GainNode; private hall!: ConvolverNode; private dry!: GainNode; private noise!: AudioBuffer; private readonly beds: { g: GainNode; f: BiquadFilterNode; k: number }[] = []; private hum!: GainNode; private vol = 0.7; voice = false; private synth: Band | null = null; private beat = NaN;
	get on(): boolean { return !!this.ctx && this.vol > 0; }
	get volume(): number { return this.vol; }
	/** Browsers only allow sound after a gesture, so this is called from one. */
	start(): void {
		if (this.ctx) { void this.ctx.resume(); return; } const c = this.ctx = new AudioContext(); this.out = c.createGain(); this.out.gain.value = this.vol; const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; this.out.connect(lim).connect(c.destination);
		const L = c.sampleRate * 4; this.noise = c.createBuffer(2, L, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = this.noise.getChannelData(ch); let b = 0; for (let i = 0; i < L; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = b * 3.2 + w * 0.12; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[i] = d[i] * k + d[L - 4000 + i] * (1 - k); } }
		const ir = c.createBuffer(2, c.sampleRate * 2.2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.42)); } this.hall = c.createConvolver(); this.hall.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.22; this.hall.connect(wet).connect(this.out); this.dry = c.createGain(); this.dry.connect(this.out); this.dry.connect(this.hall);
		// Three crowd beds: a murmur everyone shares, and a vowel-shaped roar for each end.
		for (const [f, q, k, pan] of [[420, 0.5, 0, 0], [720, 0.9, 1, -0.5], [820, 0.9, 2, 0.5], [2100, 0.7, 3, 0]] as const) { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopEnd = 3.9; s.playbackRate.value = 0.86 + k * 0.11; const bf = c.createBiquadFilter(); bf.type = "bandpass"; bf.frequency.value = f; bf.Q.value = q; const g = c.createGain(); g.gain.value = 0; const p = c.createStereoPanner(); p.pan.value = pan; s.connect(bf).connect(g).connect(p).connect(this.out); s.start(0, k * 0.9); this.beds.push({ g, f: bf, k }); }
		this.hum = c.createGain(); this.hum.gain.value = 0; for (const f of [49, 98.4, 147]) { const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = f; const g = c.createGain(); g.gain.value = f > 100 ? 0.15 : 0.5; o.connect(g).connect(this.hum); o.start(); } this.hum.connect(this.out);
	}
	setVolume(v: number): void { this.vol = v; if (this.ctx) this.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
	/** Follow the crowd's mood; `slow` is a replay, where the hall drops away. */
	mood(m: { home: number; away: number; all: number }, slow: boolean, quiet: boolean): void {
		const c = this.ctx; if (!c) return; const T = c.currentTime, k = quiet ? 0 : slow ? 0.4 : 1, set = (g: AudioParam, v: number, up = 0.18): void => { g.setTargetAtTime(v, T, v > g.value ? up : 0.9); };
		set(this.beds[0].g.gain, k * (0.16 + 0.16 * m.all)); set(this.beds[1].g.gain, k * 0.62 * m.home ** 1.6); set(this.beds[2].g.gain, k * 0.55 * m.away ** 1.6); set(this.beds[3].g.gain, k * 0.20 * Math.max(m.home, m.away) ** 2.2); this.beds[1].f.frequency.setTargetAtTime(620 + 420 * m.home, T, 0.2); this.beds[2].f.frequency.setTargetAtTime(640 + 420 * m.away, T, 0.2); this.hum.gain.setTargetAtTime(quiet ? 0 : 0.012, T, 0.4);
	}
	/** The band, on the show's clock. It is told the time, and works out for itself whether that is running true. */
	band(on: boolean, clock: number, dt: number, energy: number, level = 1): void {
		const c = this.ctx; if (!c) return; const d = clock - this.beat; this.beat = clock; if (!on && !this.synth) return; this.synth ??= new Band(c, this.noise, this.out, this.hall); this.synth.play(on && this.vol > 0, clock, Math.abs(d - dt) < 0.25 * dt + 0.002 || Math.abs(d) > 0.5, energy, level);
	}
	private burst(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = "bandpass", at = 0): void { const c = this.ctx!; const T = c.currentTime + at, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(gain, T); g.gain.exponentialRampToValueAtTime(0.0004, T + dur); s.connect(f).connect(g).connect(this.dry); s.start(T, Math.random() * 3, dur + 0.05); }
	private tone(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = "sine", at = 0): void { const c = this.ctx!; const T = c.currentTime + at, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, T); o.frequency.exponentialRampToValueAtTime(f1, T + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(gain, T + 0.006); g.gain.exponentialRampToValueAtTime(0.0004, T + dur); o.connect(g).connect(this.dry); o.start(T); o.stop(T + dur + 0.05); }
	whistle(n = 1, long = 0.35): void { if (!this.on) return; const c = this.ctx!; for (let i = 0; i < n; i++) { const T = c.currentTime + i * (long + 0.12), o = c.createOscillator(), v = c.createOscillator(), vg = c.createGain(), g = c.createGain(); o.type = "square"; o.frequency.value = 2850; v.frequency.value = 34; vg.gain.value = 190; v.connect(vg).connect(o.frequency); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(0.055, T + 0.02); g.gain.setValueAtTime(0.055, T + long - 0.04); g.gain.linearRampToValueAtTime(0, T + long); o.connect(g).connect(this.dry); o.start(T); v.start(T); o.stop(T + long); v.stop(T + long); } }
	catchBall(p: number): void { if (!this.on) return; this.burst(0.06, 900, 1.2, 0.35 * p); this.tone(190, 90, 0.08, 0.28 * p); }
	throwBall(p: number): void { if (!this.on) return; this.burst(0.12, 1500, 0.8, 0.10 * p); }
	thud(p: number): void { if (!this.on) return; this.tone(130, 48, 0.2, 0.6 * p); this.burst(0.07, 500, 0.7, 0.4 * p); }
	rim(): void { if (!this.on) return; for (const [f, g] of [[310, 0.3], [742, 0.2], [1218, 0.12]] as const) this.tone(f, f * 0.985, 0.7, g, "triangle"); this.thud(0.7); }
	squeak(): void { if (!this.on) return; const f = 1700 + Math.random() * 900; this.tone(f, f * (1.1 + Math.random() * 0.25), 0.07 + Math.random() * 0.05, 0.028, "sawtooth"); }
	score(pts: number): void { if (!this.on) return; this.thud(1); const base = pts > 1 ? 233 : 196; [1, 1.5, 2, ...(pts > 1 ? [2.5] : [])].forEach((k, i) => this.tone(base * k, base * k, 1.3, 0.13, "sawtooth", 0.25 + i * 0.05)); }
	horn(): void { if (!this.on) return; for (const f of [146, 185, 220]) this.tone(f, f * 0.99, 1.7, 0.16, "sawtooth"); }
	say(text: string, urgent: boolean): void { if (!this.voice || !this.vol || typeof speechSynthesis === "undefined") return; if (speechSynthesis.speaking && !urgent) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = urgent ? 1.18 : 1.06; u.pitch = urgent ? 1.12 : 1; u.volume = Math.min(1, this.vol * 1.3); u.lang = "en-GB"; speechSynthesis.speak(u); }
	hush(): void { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); }
	/** Sound out everything film crossed between a and b. */
	cross(w: World, a: number, b: number): void {
		const N = w.night; if (!this.on || !N) return; const F = N.film;
		for (const f of F.flights) { if (f.start > b) break; if (f.start > a) { if (f.leg) this.thud(0.7); else this.throwBall(f.purpose === "shot" ? 2.4 : 1); } for (const s of f.segs.slice(0, -1)) if (s.t1 > a && s.t1 <= b && s.t1 < f.end) this.thud(0.5); }
		for (const e of F.eventsBetween(a, b)) switch (e.kind) { case "catch": this.catchBall(e.loose ? 0.6 : 1); break; case "score": this.score(e.points); this.whistle(1, 0.5); break; case "shot": if (e.outcome === "rim") this.rim(); else this.thud(0.8); break; case "foul": this.whistle(e.class === "major" ? 2 : 1, e.class === "major" ? 0.3 : 0.2); break; case "turnStart": this.whistle(1, 0.8); break; case "turnEnd": case "matchEnd": this.horn(); break; case "turnover": if (e.cause === "steps" || e.cause === "seconds") this.whistle(1, 0.2); break; }
		if (Math.random() < (b - a) * 1.6) { const r = (Math.random() * F.players.length) | 0; if (F.visible(r, b)) { const v0 = F.vel(r, b - 0.15), v1 = F.vel(r, b + 0.15); if (Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) > 1.1) this.squeak(); } }
	}
}
