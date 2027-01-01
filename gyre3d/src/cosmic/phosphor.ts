/**
 * A floor that remembers: phosphorescent varnish, lit by whoever last stood on it.
 *
 * A trail that decays is the usual example of something that must be accumulated frame by frame, and an accumulated trail is
 * wrong after a scrub and wrong in a replay. This one is not accumulated. The film already knows every footfall that was
 * planned (film/tracks.ts) and where the ball was, so the last few seconds of both are drawn afresh for the second asked for.
 */
import * as THREE from "three";
import { seek, smooth, type Film } from "../film/film";
import { ARBITER, WING2, type Tracks } from "../film/tracks";
import { MAX_PLAYERS } from "../film/record";

/** Half the side of the square of floor it covers, how long a print lasts, and the most marks there can be at once. */
export const SPAN = 18.2, LASTS = 5, MOST = 1800;
export interface Mark { x: number; z: number; yaw: number; /** Seconds since the weight came off it. */ age: number; k: number; row: number; ball: boolean }
/** Every mark on the floor at film second t. */
export const marksAt = (F: Film, tracks: Tracks, t: number): Mark[] => {
	const out: Mark[] = [], from = F.sceneStart(t), add = (row: number): void => {
		const T = tracks.all[row]; for (const f of [0, 1] as const) { const L = T.feet[f]; for (let i = seek(L, t, (s) => s.land); i >= 0; i--) { const s = L[i], age = Math.max(0, t - s.lift); if (age > LASTS || s.land < from - 1e-6) break; if (Math.hypot(s.x, s.z) > 17.9 || out.length >= MOST - 500) continue; out.push({ x: s.x, z: s.z, yaw: s.yaw, age, k: smooth(-0.01, 0.06, t - s.land), row, ball: false }); } }
	};
	for (let r = 0; r < F.players.length && r < MAX_PLAYERS; r++) if (F.visible(r, t)) add(r); for (let r = ARBITER; r <= WING2; r++) add(r);
	// The ball draws a line, however fast it goes: close marks where it dawdles, and enough between where it does not.
	let px = NaN, pz = 0; for (let i = 0, n = 0; i < 80 && n < 420; i++) { const s = t - i * 0.03; if (s < from) break; const b = F.ball(s), x = b.x, z = -b.y; if (!b.visible || Math.hypot(x, z) > 17.9) { px = NaN; continue; } const gap = Number.isFinite(px) ? Math.hypot(x - px, z - pz) : 0, m = gap > 3 ? 1 : Math.max(1, Math.ceil(gap / 0.1)), k = 0.35 + 0.65 * (1 - smooth(0.2, 1.8, b.h)); for (let j = 1; j <= m; j++, n++) { const f = gap > 3 ? 1 : j / m; out.push({ x: Number.isFinite(px) ? px + (x - px) * f : x, z: Number.isFinite(px) ? pz + (z - pz) * f : z, yaw: 0, age: (i - 1 + f) * 0.03 + (i ? 0 : 0.03 * (1 - f)), k: k * Math.min(1, 0.25 + gap * 2.5), row: -1, ball: true }); } px = x; pz = z; }
	return out;
};

export class Phosphor {
	readonly target: THREE.WebGLRenderTarget; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(-SPAN, SPAN, SPAN, -SPAN, -1, 1); private readonly at: THREE.InstancedBufferAttribute; private readonly col: THREE.InstancedBufferAttribute; private readonly g = new THREE.InstancedBufferGeometry();
	constructor(private readonly renderer: THREE.WebGLRenderer) {
		this.target = new THREE.WebGLRenderTarget(1536, 1536, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.target.texture.anisotropy = 8;
		const g = this.g; g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); this.col = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); g.setAttribute("iAt", this.at); g.setAttribute("iCol", this.col); g.instanceCount = 0;
		const m = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
			// The map's v runs with z, so a print's toe points the way the foot did.
			vertexShader: /* glsl */`attribute vec4 iAt; attribute vec4 iCol; varying vec2 q; varying vec3 vC; varying float vA; varying float vK; void main(){ bool ball=iCol.a<0.; vK=iCol.a; vA=iAt.w; vC=iCol.rgb; vec2 s=ball?vec2(.34):vec2(.20,.30); q=position.xy; float c=cos(iAt.z),n=sin(iAt.z); vec2 p=position.xy*s; p=vec2(p.x*c+p.y*n,-p.x*n+p.y*c); gl_Position=projectionMatrix*vec4(iAt.xy+p,0.,1.); }`,
			fragmentShader: /* glsl */`varying vec2 q; varying vec3 vC; varying float vA; varying float vK;
void main(){ float d, k=abs(vK); if(vK<0.) d=length(q)-.18; else { vec2 p=q*vec2(.20,.30); d=min(length((p-vec2(0.,.055))*vec2(1.35,.9))-.056,length((p+vec2(0.,.085))*vec2(1.2,1.))-.034); d/=.20; }
 float body=1.-smoothstep(-.06,.05,d), halo=exp(-max(d,0.)*7.)*(1.-smoothstep(.55,1.,max(abs(q.x),abs(q.y)))); vec3 c=vC*(exp(-vA*.62)*(vK<0.?.38:1.05))+vec3(.75,.85,1.2)*exp(-vA*5.)*(vK<0.?.10:.9); gl_FragColor=vec4(c*k*(body+halo*.38)*(1.-smoothstep(${(LASTS - 0.8).toFixed(1)},${LASTS.toFixed(1)},vA)),1.); }` });
		const o = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o);
	}
	draw(marks: readonly Mark[], colour: (row: number) => THREE.Color): void {
		marks.forEach((m, i) => { const c = colour(m.row); this.at.setXYZW(i, m.x, m.z, m.yaw, m.age); this.col.setXYZW(i, c.r, c.g, c.b, m.ball ? -m.k : m.k); }); this.at.needsUpdate = this.col.needsUpdate = true; this.g.instanceCount = marks.length;
		const R = this.renderer, was = R.getRenderTarget(); R.setRenderTarget(this.target); R.clear(); R.render(this.scene, this.cam); R.setRenderTarget(was);
	}
}
