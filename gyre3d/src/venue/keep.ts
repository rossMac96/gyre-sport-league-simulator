/** The Keep of section 4, with a real hole where the Window is, and the light that comes out of it. */
import * as THREE from "three";
import { REFLECT_LAYER } from "../athlete/squad";
import { FLOOR_NOISE } from "./floor";

const arc = (r: number, y0: number, y1: number, a0: number, a1: number, n: number): THREE.BufferGeometry => { const g = new THREE.CylinderGeometry(r, r, y1 - y0, n, 1, true, a0, a1 - a0); g.translate(0, (y0 + y1) / 2, 0); return g; };

const WARM = new THREE.Color("#ff8a2a");
export class Keep {
	readonly group = new THREE.Group(); readonly drum = new THREE.Group(); readonly spot: THREE.SpotLight;
	readonly halo: THREE.ShaderMaterial; private readonly beam: THREE.ShaderMaterial; private readonly glow: THREE.MeshBasicMaterial; private readonly inner: THREE.PointLight; readonly body: THREE.MeshStandardMaterial; readonly beat = { value: 0 }; private readonly uv = { value: 0 }; private readonly lamp = new THREE.Color("#ffc48c");
	constructor(shadow: number) {
		const body = this.body = new THREE.MeshStandardMaterial({ color: "#3a4650", roughness: 0.55, metalness: 0.45 }), trim = new THREE.MeshStandardMaterial({ color: "#c9d0d2", roughness: 0.32, metalness: 0.85 }), orange = new THREE.MeshStandardMaterial({ color: "#ef6a12", roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: "#0c0f12", roughness: 0.9, side: THREE.DoubleSide });
		body.side = THREE.DoubleSide;
		body.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO=position;");
			s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vO; ${FLOOR_NOISE}`).replace("#include <color_fragment>", /* glsl */`float an=atan(vO.x,vO.z); float seg=fract(an/6.2831853*24.); float sm=1.-smoothstep(.0,.02,min(seg,1.-seg)); diffuseColor.rgb*=.85+.3*fn(vec2(an*30.,vO.y*7.)); diffuseColor.rgb*=1.-.6*sm; float hz=1.-smoothstep(.002,.006,abs(vO.y-1.05)); diffuseColor.rgb*=1.-.5*hz; vec3 stripe=vec3(.80,.27,.03); float back=abs(an)>2.6?1.:0.; float ln=step(.42,vO.y)*step(vO.y,.47); diffuseColor.rgb=mix(diffuseColor.rgb,stripe,ln*.9);`); };
		const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = this.drum): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.layers.enable(REFLECT_LAYER); p.add(o); return o; };
		const R = 0.8, w = Math.asin(0.225 / R), sp = Math.asin(0.15 / R), T = Math.PI * 2;   // CylinderGeometry theta 0 is +z: the Window
		add(arc(R, 0.3, 1.2, 0, T, 72), body); add(arc(R, 1.8, 2.0, 0, T, 72), body); add(arc(R, 1.2, 1.8, w, T - w, 64), body); add(arc(R, 0.03, 0.3, Math.PI + sp, 3 * Math.PI - sp, 64), body);
		const roof = new THREE.CylinderGeometry(R, R, 0.02, 72); roof.translate(0, 2.0, 0); add(roof, body); const base = new THREE.CylinderGeometry(1.2, 1.24, 0.03, 72); base.translate(0, 0.015, 0); add(base, trim, this.group);
		// Throat: a tunnel, 0.45 x 0.60, 0.30 deep, lit from behind the curtain
		const z1 = Math.cos(w) * R, box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, y, z); return add(g, m); };
		const lining = new THREE.MeshStandardMaterial({ color: "#f3e6d0", roughness: 0.8, emissive: "#ff9a3c", emissiveIntensity: 0.9 });
		box(0.012, 0.6, 0.3, 0.231, 1.5, z1 - 0.15, lining); box(0.012, 0.6, 0.3, -0.231, 1.5, z1 - 0.15, lining); box(0.474, 0.012, 0.3, 0, 1.194, z1 - 0.15, lining); box(0.474, 0.012, 0.3, 0, 1.806, z1 - 0.15, lining);
		this.glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.35, 0.55) });
		// Under ultraviolet the curtain is a way through to somewhere: a whirl of amber, falling in. Amber always, because amber is the Window.
		{ const T = this.beat, K = this.uv; this.glow.onBeforeCompile = (s) => { s.uniforms.uWhirlT = T; s.uniforms.uWhirl = K; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvQ=position.xy-vec2(0.,1.5);"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vQ; uniform float uWhirlT; uniform float uWhirl;").replace("#include <opaque_fragment>", /* glsl */`{ float r=length(vQ*vec2(1.,.8)), a=atan(vQ.y,vQ.x), l=log(max(r,.012)); float w=pow(.5+.5*cos(a*3.+l*5.+uWhirlT*3.1415927),2.), v=pow(.5+.5*cos(a*5.-l*7.-uWhirlT*4.712389),4.); vec3 c=mix(vec3(1.5,.16,.02),vec3(3.4,1.7,.30),w)*(.35+.9*w)+vec3(1.7,.10,.75)*v*.55+vec3(4.,3.,1.7)*exp(-r*11.); outgoingLight=mix(outgoingLight,c,uWhirl); }\n#include <opaque_fragment>`); }; } const cur = new THREE.PlaneGeometry(1.1, 0.9); cur.translate(0, 1.5, 0.12); add(cur, this.glow).castShadow = false;
		for (const x of [-1, 1]) box(0.028, 0.68, 0.05, x * 0.245, 1.5, z1 + 0.012, orange); for (const y of [1.186, 1.814]) box(0.518, 0.028, 0.05, 0, y, z1 + 0.012, orange);
		// Spout and its lip, opposite
		box(0.36, 0.022, 0.40, 0, 0.02, -(R + 0.18), trim); for (const x of [-1, 1]) box(0.02, 0.09, 0.40, x * 0.17, 0.055, -(R + 0.18), trim); box(0.30, 0.30, 0.02, 0, 0.16, -0.42, dark); for (const x of [-1, 1]) box(0.01, 0.27, 0.36, x * 0.152, 0.165, -0.60, dark); box(0.30, 0.01, 0.36, 0, 0.30, -0.60, dark);
		const rim = new THREE.TorusGeometry(R + 0.004, 0.012, 8, 96); rim.rotateX(Math.PI / 2); for (const y of [2.0, 2.2]) { const g = rim.clone(); g.translate(0, y, 0); add(g, trim); }
		this.halo = new THREE.ShaderMaterial({ uniforms: { uFlash: { value: 0 }, uCol: { value: new THREE.Color("#fff") }, uDir: { value: 1 }, uT: { value: 0 }, uOn: { value: 1 } }, side: THREE.DoubleSide,
			vertexShader: `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
			fragmentShader: /* glsl */`varying vec3 p; uniform float uFlash; uniform vec3 uCol; uniform float uDir; uniform float uT; uniform float uOn; void main(){ float a=atan(p.x,p.z); float px=fract(a/6.2831853*180.); float led=smoothstep(.0,.12,px)*smoothstep(1.,.88,px)*smoothstep(2.02,2.035,p.y)*smoothstep(2.18,2.165,p.y); float in_=1.-smoothstep(.62,.635,abs(a)); float core=1.-smoothstep(.25,.6,abs(a)); float chase=.75+.25*sin(a*14.*uDir+uT*3.); vec3 c=mix(vec3(.02,.035,.05),mix(vec3(2.4,.85,.12),vec3(4.2,2.2,.7),core)*chase,in_*uOn); c=mix(c,uCol*6.,uFlash); gl_FragColor=vec4(c*led+vec3(.004),1.); }` });
		const hm = new THREE.Mesh(arc(R - 0.01, 2.0, 2.2, 0, T, 96), this.halo); hm.layers.enable(REFLECT_LAYER); this.drum.add(hm); const lid = new THREE.CircleGeometry(R, 48); lid.rotateX(-Math.PI / 2); lid.translate(0, 2.19, 0); add(lid, body);
		// Haze in the live cone: a few stacked fans
		this.beam = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
			vertexShader: `varying vec3 p; varying vec3 w; void main(){ p=position; vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }`,
			fragmentShader: /* glsl */`varying vec3 p; varying vec3 w; uniform float uT; uniform float uK; ${FLOOR_NOISE} void main(){ float r=length(p.xz),a=atan(p.x,p.z); float edge=smoothstep(.635,.40,abs(a)); float n=fn(w.xz*.7+vec2(uT*.14,-uT*.1))*.6+fn(w.xz*2.1-vec2(uT*.2,0.))*.4; float k=edge*exp(-(r-.8)*.30)*(.35+.9*n)*smoothstep(.78,1.3,r); vec3 V=normalize(cameraPosition-w); k*=smoothstep(.0,.25,abs(V.y)); gl_FragColor=vec4(vec3(1.,.55,.22)*k*.075*uK,1.); }` });
		for (let i = 0; i < 6; i++) { const f = i / 5, g = new THREE.RingGeometry(0.8, 12, 40, 10, Math.PI / 2 - 0.64, 1.28); g.rotateX(-Math.PI / 2); g.scale(1, 1, -1); const q = g.getAttribute("position"); for (let k = 0; k < q.count; k++) { const r = Math.hypot(q.getX(k), q.getZ(k)); q.setY(k, 1.24 + 0.52 * f + (r - 0.8) * (f - 0.42) * 0.10); } const o = new THREE.Mesh(g, this.beam); o.renderOrder = 5; o.frustumCulled = false; this.drum.add(o); }
		this.group.add(this.drum);
		// The Halo's lamp: a wedge of light over the floor, so whoever stands in the cone is lit by it and throws a shadow away from the Keep
		const s = this.spot = new THREE.SpotLight("#ffc48c", 3.8, 0, 1.06, 0.15, 0); s.position.set(0, 3.3, 0); s.castShadow = true; s.shadow.mapSize.set(shadow, shadow); s.shadow.camera.near = 0.9; s.shadow.camera.far = 24; s.shadow.bias = -0.0012; s.shadow.normalBias = 0.02; s.shadow.radius = 2.5; s.map = this.cookie(1.06, 0.50); this.drum.add(s, s.target); s.target.position.set(0, 3.3 - Math.sin(0.5) * 10, Math.cos(0.5) * 10);
		this.inner = new THREE.PointLight("#ff9c48", 2.2, 5, 2); this.inner.position.set(0, 1.5, 1.05); this.drum.add(this.inner);
	}
	/** The cone's edges are planes through the drum's axis, so in the lamp's own projection they are straight lines to the point below it. */
	private cookie(half: number, down: number): THREE.Texture {
		const N = 256, d = new Uint8Array(N * N * 4), k = Math.tan(half), cd = Math.cos(down), sd = Math.sin(down);
		for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = ((x + 0.5) / N * 2 - 1) * k, v = ((y + 0.5) / N * 2 - 1) * k, fz = cd + v * sd, fy = -sd + v * cd, a = Math.abs(Math.atan2(u, fz)), el = -fy / Math.hypot(u, fz); const e = 1 - THREE.MathUtils.smoothstep(a, 0.585, 0.65), grow = THREE.MathUtils.clamp(0.33 / Math.max(el, 0.05), 0.12, 1), c = e * grow * (fz > 0 ? 1 : 0) * 255, i = (y * N + x) * 4; d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255; }
		const t = new THREE.DataTexture(d, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
	}
	/** How far the ultraviolet is up. The Halo's lamp stays amber and gains, being now the only warm light in the hall. */
	cosmic(k: number): void { this.uv.value = k; this.spot.color.copy(this.lamp).lerp(WARM, k); this.gain = 1 - 0.35 * k; }
	private gain = 1;
	/** The camera over the Window looks straight down the haze, which would fog its picture. */
	haze(on: boolean): void { for (const o of this.drum.children) if ((o as THREE.Mesh).material === this.beam) o.visible = on; }
	/** Heading in radians clockwise from twelve; `flash` is the score light, `lit` how live the cone is. */
	set(heading: number, dir: number, t: number, flash: number, col: THREE.Color, lit: number): void {
		this.drum.rotation.y = Math.PI - heading; const u = this.halo.uniforms; u.uFlash.value = flash; u.uCol.value.copy(col); u.uDir.value = dir; u.uT.value = t; u.uOn.value = lit; this.beam.uniforms.uT.value = t; this.beam.uniforms.uK.value = lit * (1 + flash * 2) * (1 + 1.1 * this.uv.value); this.beat.value = t % 3600; this.spot.intensity = 5.5 * this.gain * lit * (1 + flash * 1.2); this.inner.intensity = 2.2 + flash * 12;
	}
}
