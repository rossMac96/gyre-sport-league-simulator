/**
 * The band: a synthesiser set at 120, in G minor, because the hall's own score chord is G and B flat.
 *
 * It does not keep its own time. Every step is placed on the show's clock, the one the lasers and the boards run by, and
 * only a tenth of a second ahead, so the drums and the lights land together and a scrub moves them both. While a replay
 * runs that clock slow the drums stop and the chords carry on under a closed filter, which is what a DJ would do.
 */
import { BAR, BEAT, PHRASE } from "./desk";

/** Sixteenths. */
const S = BEAT / 4, AHEAD = 0.14;
/** Semitones above G, a bar each: G minor, E flat, B flat, F, and D to come home on. */
const CHORDS: readonly (readonly number[])[] = [[0, 3, 7, 10], [0, 3, 7, 14], [-4, 0, 3, 7], [-4, 3, 7, 12], [3, 7, 10, 14], [3, 7, 10, 12], [-2, 2, 5, 9], [-5, -1, 2, 5]];
const ROOTS = [0, 0, -4, -4, 3, 3, -2, -5], hz = (n: number): number => 196 * 2 ** (n / 12);
/** The tune, two bars to a line, a dash for a rest: scale steps of G minor pentatonic. */
const TUNE = ["7--5--3-5---3-0-", "3--3--5-7-------", "10--7-5-7---5-3-", "5-5-3-0-3-------"], PENTA: Record<string, number> = { "0": 0, "3": 3, "5": 5, "7": 7, "10": 10 };
const NOTES = TUNE.map((l) => { const out: (number | null)[] = []; for (let i = 0; i < l.length; i++) { if (l[i] === "-") out.push(null); else if (l[i] === "1" && l[i + 1] === "0") { out.push(PENTA["10"]); i++; } else out.push(PENTA[l[i]]); } while (out.length < 16) out.push(null); return out; });
const BASS = [1, 0, 0.55, 0.8, 0, 0.7, 0.6, 0, 0.9, 0, 0.55, 0.8, 0, 0.7, 0.5, 0.75];

export interface Part { kick: number; clap: number; hat: number; open: number; bass: number; arp: number; pad: number; tune: number; crash: number; rise: number }
/** What is played on a step, by how lively the hall is. Pure, so the arrangement can be read without listening to it. */
export const partsAt = (step: number, energy: number): Part => {
	const n = Math.floor(step), s = ((n % 16) + 16) % 16, bar = Math.floor(n / 16), b8 = ((bar % 8) + 8) % 8, phrase = Math.floor(bar / 8), fill = b8 === 7 && s >= 12, big = energy > 0.55;
	return {
		kick: s % 4 === 0 && !(b8 === 7 && s === 12) ? 1 : b8 === 3 && s === 14 ? 0.5 : 0, clap: s === 4 || s === 12 ? 1 : fill && s % 2 === 1 ? 0.5 : 0, hat: s % 2 === 0 ? 0.45 : 0.22 + 0.2 * energy, open: s % 4 === 2 ? 0.6 + 0.4 * energy : 0,
		bass: BASS[s], arp: big || ((phrase % 2) + 2) % 2 === 1 ? 0.55 + 0.45 * energy : s % 2 === 0 ? 0.35 : 0, pad: s === 0 ? 1 : 0, tune: big ? 1 : ((phrase % 4) + 4) % 4 === 2 ? 0.55 : 0, crash: b8 === 0 && s === 0 ? 1 : 0, rise: b8 === 6 && s === 0 ? 1 : 0,
	};
};

export class Band {
	private readonly bus: GainNode; private readonly tone: BiquadFilterNode; private readonly duck: GainNode; private readonly echo: DelayNode; private readonly drums: GainNode; private anchor = NaN; private next = 0; private loose = 0; private last = 0; private lp = 0; private up = false;
	constructor(private readonly c: AudioContext, private readonly noise: AudioBuffer, out: AudioNode, hall: AudioNode) {
		this.bus = c.createGain(); this.bus.gain.value = 0; this.tone = c.createBiquadFilter(); this.tone.type = "lowpass"; this.tone.frequency.value = 400; this.tone.Q.value = 0.8; this.tone.connect(this.bus); this.bus.connect(out); const room = c.createGain(); room.gain.value = 0.18; this.bus.connect(room).connect(hall);
		// Everything but the drums leans out of the way of the kick.
		this.duck = c.createGain(); this.duck.connect(this.tone); this.drums = c.createGain(); this.drums.connect(this.tone);
		this.echo = c.createDelay(1); this.echo.delayTime.value = S * 3; const back = c.createGain(), shade = c.createBiquadFilter(); back.gain.value = 0.42; shade.type = "lowpass"; shade.frequency.value = 2600; this.echo.connect(shade).connect(back).connect(this.echo); back.connect(this.duck);
	}
	/** `clock` is the show's, `true_` whether it is running at one second a second. */
	play(on: boolean, clock: number, true_: boolean, energy: number, level = 1): void {
		const c = this.c, now = c.currentTime; this.bus.gain.setTargetAtTime(on ? 0.30 * level : 0, now, on ? 0.25 : 0.12); if (!on) { this.up = false; return; } const dt = Math.min(0.25, Math.max(0, now - this.last)); this.last = now;
		this.tone.frequency.setTargetAtTime(true_ ? 5200 + 11000 * energy : 520, now, true_ ? 0.12 : 0.2); this.drums.gain.setTargetAtTime(true_ ? 1 : 0, now, 0.04);
		// Off the clock it counts for itself; back on it, it takes the clock's word.
		this.loose = true_ ? clock : this.loose + dt; const want = now - this.loose;
		if (!this.up || !Number.isFinite(this.anchor) || Math.abs(want - this.anchor) > 0.09) { this.anchor = want; this.next = Math.ceil((now - want + 0.02) / S); this.up = true; } else this.anchor += (want - this.anchor) * 0.04;
		for (let n = 0; n < 8 && this.anchor + this.next * S < now + AHEAD; n++, this.next++) this.step(this.next, Math.max(now, this.anchor + this.next * S), energy, true_);
	}
	private step(n: number, t: number, energy: number, drums: boolean): void {
		const P = partsAt(n, energy), s = ((n % 16) + 16) % 16, bar = ((Math.floor(n / 16) % 8) + 8) % 8, chord = CHORDS[bar];
		if (drums) {
			if (P.kick) { this.kick(t, P.kick); const g = this.duck.gain; g.cancelScheduledValues(t); g.setValueAtTime(0.28, t); g.linearRampToValueAtTime(1, t + BEAT * 0.72); }
			if (P.clap) for (const d of [0, 0.011, 0.024]) this.hiss(t + d, 0.16, 1750, 0.9, 0.30 * P.clap, "bandpass"); this.hiss(t, 0.035, 9000, 0.6, 0.10 * P.hat, "highpass"); if (P.open) this.hiss(t, 0.16, 7600, 0.6, 0.09 * P.open, "highpass"); if (P.crash) this.hiss(t, 1.9, 5200, 0.3, 0.16, "highpass"); if (P.rise) this.rise(t);
		}
		if (P.bass && drums) this.pluck(t, hz(ROOTS[bar] - 24 + (s % 8 === 6 ? 12 : 0)), S * 0.95, 0.34 * P.bass, "sawtooth", 260 + 900 * energy, 6, this.duck);
		if (P.arp) { const up = [0, 1, 2, 3, 2, 1][(n % 6 + 6) % 6], v = hz(chord[up] + 12 * (1 + (s >> 3))); this.pluck(t, v, S * 1.5, 0.075 * P.arp, "square", 1500 + 2600 * energy, 3, this.duck, true); }
		if (P.pad) this.pad(t, chord); if (P.tune) { const q = NOTES[(bar >> 1) % 4][(n % 32 + 32) % 32 >> 1]; if (n % 2 === 0 && q !== null) this.pluck(t, hz(q + 12), S * 3.4, 0.11 * P.tune, "sawtooth", 3200, 1.5, this.duck, true); }
	}
	private env(t: number, dur: number, peak: number, to: AudioNode): GainNode { const g = this.c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0004, t + dur); g.connect(to); return g; }
	private kick(t: number, k: number): void { const o = this.c.createOscillator(); o.frequency.setValueAtTime(165, t); o.frequency.exponentialRampToValueAtTime(47, t + 0.09); o.connect(this.env(t, 0.32, 0.95 * k, this.drums)); o.start(t); o.stop(t + 0.34); this.hiss(t, 0.012, 3000, 0.5, 0.25 * k, "highpass"); }
	private hiss(t: number, dur: number, f: number, q: number, k: number, type: BiquadFilterType): void { const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(this.env(t, dur, k * 3, this.drums)); s.start(t, (this.next * 0.37) % 3, dur + 0.05); }
	private rise(t: number): void { const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(), g = this.c.createGain(), D = BAR * 2; s.buffer = this.noise; s.loop = true; s.loopEnd = 3.9; b.type = "bandpass"; b.Q.value = 1.4; b.frequency.setValueAtTime(300, t); b.frequency.exponentialRampToValueAtTime(7000, t + D); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + D * 0.97); g.gain.linearRampToValueAtTime(0, t + D); s.connect(b).connect(g).connect(this.drums); s.start(t); s.stop(t + D + 0.05); }
	private pluck(t: number, f: number, dur: number, k: number, type: OscillatorType, cut: number, q: number, to: AudioNode, wet = false): void { const o = this.c.createOscillator(), b = this.c.createBiquadFilter(), e = this.env(t, dur, k, to); if (wet) e.connect(this.echo); o.type = type; o.frequency.value = f; b.type = "lowpass"; b.Q.value = q; b.frequency.setValueAtTime(cut * 2.4, t); b.frequency.exponentialRampToValueAtTime(Math.max(80, cut * 0.5), t + dur); o.connect(b).connect(e); o.start(t); o.stop(t + dur + 0.02); }
	private pad(t: number, chord: readonly number[]): void { const g = this.c.createGain(), b = this.c.createBiquadFilter(); b.type = "lowpass"; b.frequency.setValueAtTime(700, t); b.frequency.linearRampToValueAtTime(1500, t + BAR * 0.6); b.frequency.linearRampToValueAtTime(800, t + BAR); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.12); g.gain.setValueAtTime(0.05, t + BAR - 0.05); g.gain.linearRampToValueAtTime(0.0001, t + BAR + 0.25); b.connect(g).connect(this.duck); for (const n of chord) for (const d of [-7, 6]) { const o = this.c.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(n); o.detune.value = d; o.connect(b); o.start(t); o.stop(t + BAR + 0.3); } }
}
export const PHRASE_STEPS = PHRASE / S;
