/** The hall's LED boards: one canvas a lamp to a texel, the boards that show it, and the light they throw back into the room. */
import * as THREE from "three";
import { REFLECT_LAYER } from "../athlete/squad";
import { luma, type Kit } from "../athlete/look";
import type { Club } from "../league/clubs";
import { crestAtlas, GLYPH_SETS, GLYPHS, glyphSheet, IDENTITY, sdfTexture, sponsorAtlas, wordsAtlas } from "./kit/art.js";
import { loadLedFonts } from "./kit/fonts.js";
import { BOARD_FRAGMENT, BOARD_VERTEX, GLOW_FRAGMENT, SHOW_FRAGMENT, SHOW_VERTEX } from "./glsl";
import { GATE, GUTTER, KIND, LANES, layout, SHEET_W, type Seg } from "./layout";
import { TAKE, TURN, type Show } from "./show";
import { SPONSORS } from "./sponsors";

/** Metres a second a moment travels round the hall; the whole ring is lit in under two seconds. */
const WAVE = 34, FEED = [736, 320] as const;
const ink = (c: string): string => (luma(c) > 0.35 ? "#0a1420" : "#ffffff");
const V4 = (x = 0, y = 0, z = 0, w = 0): THREE.Vector4 => new THREE.Vector4(x, y, z, w);
const quadGeometry = (seg: Seg): THREE.BufferGeometry => {
	const g = new THREE.BufferGeometry(), dots = LANES[seg.kind].dots, G = GUTTER, pos: number[] = [], show: number[] = [], at: number[] = [], du = G / seg.w, dv = G / seg.h;
	for (const v of [-dv, 1 + dv]) for (const u of [-du, 1 + du]) { pos.push(seg.x + u * seg.w, seg.y + v * seg.h, 0); show.push(seg.s0 + u * (seg.s1 - seg.s0), v, KIND[seg.kind], seg.len); at.push(seg.b0 + u * (seg.b1 - seg.b0), dots, seg.index, 0); }
	g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("aShow", new THREE.Float32BufferAttribute(show, 4)); g.setAttribute("aAt", new THREE.Float32BufferAttribute(at, 4)); g.setIndex([0, 1, 2, 2, 1, 3]); return g;
};
/** The boards of one kind, in the hall. */
const boardGeometry = (segs: readonly Seg[], height: number): THREE.BufferGeometry => {
	const pos: number[] = [], nor: number[] = [], uv: number[] = [], cell: number[] = [], ix: number[] = [];
	const put = (x: number, y: number, z: number, n: readonly number[], u: number, v: number, s: Seg): void => { pos.push(x, y, z); nor.push(...n); uv.push((s.x + u * s.w) / SHEET_W, (s.y + v * s.h) / height); cell.push(s.x, s.y, s.w, s.h); };
	for (const s of segs) { const L = LANES[s.kind], o = pos.length / 3;
		if (s.kind === "oculus") { put(0, L.y, 0, [0, -1, 0], 0.5, 0.5, s); const N = 72; for (let i = 0; i <= N; i++) { const b = (i / N) * 2 * Math.PI, x = Math.sin(b), z = -Math.cos(b); put(x * L.r, L.y, z * L.r, [0, -1, 0], x / 2 + 0.5, -z / 2 + 0.5, s); if (i) ix.push(o, o + i, o + i + 1); } continue; }
		const N = s.kind === "blade" ? 1 : Math.ceil(Math.abs(s.b1 - s.b0) / 0.03), k = L.out ? 1 : -1;
		for (let i = 0; i <= N; i++) { const u = i / N, b = s.b0 + u * (s.b1 - s.b0), x = Math.sin(b), z = -Math.cos(b); for (const v of [0, 1]) put(x * L.r, L.y + v * L.h, z * L.r, [x * k, 0, z * k], u, v, s); if (i) { const q = o + i * 2; ix.push(q - 2, q, q - 1, q - 1, q, q + 1); } } }
	const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("aCell", new THREE.Float32BufferAttribute(cell, 4)); g.setIndex(ix); return g;
};

export class Boards {
	readonly group = new THREE.Group(); readonly glow: { tGlow: { value: THREE.Texture }; uGlow: { value: number } }; readonly feed: THREE.WebGLRenderTarget;
	/** Whether tonight's quality runs to solid lettering, and to pictures on the crown. */
	solid = true; pictures = true; /** How far the hall has gone cosmic. */ cosmic = 0;
	/** The names on the boards tonight; changed only between fixtures. */
	private names = { club: ["GYRE LEAGUE", "GYRE LEAGUE"], abbrev: ["GYR", "GYR"] }; private colours = ["#8fc7e8", "#0d2b47", "#0a1420", "#ef8a3a", "#0d2b47", "#0a1420"];
	private readonly plan = layout(); private readonly sheet: THREE.WebGLRenderTarget; private readonly glowRT: THREE.WebGLRenderTarget; private readonly U: Record<string, { value: any }>; private readonly face: THREE.ShaderMaterial;
	private readonly scene = new THREE.Scene(); private readonly cam: THREE.OrthographicCamera; private readonly quads: { mesh: THREE.Mesh; seg: Seg }[] = []; private readonly glowScene = new THREE.Scene(); private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	private readonly spon = sponsorAtlas(SPONSORS); private readonly glyphs = glyphSheet(); private readonly words = wordsAtlas(); private crests = this.crestsOf(); private kin = "";
	private readonly frustum = new THREE.Frustum(); private readonly m4 = new THREE.Matrix4(); private readonly ball = { crown: new THREE.Sphere(new THREE.Vector3(0, 13.8, 0), 4.8), blade: new THREE.Sphere() };
	readonly ready: Promise<void>;
	constructor(private readonly renderer: THREE.WebGLRenderer) {
		const { segs, height } = this.plan, half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
		this.sheet = new THREE.WebGLRenderTarget(SHEET_W, height, { ...half, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.sheet.texture.anisotropy = 8;
		this.glowRT = new THREE.WebGLRenderTarget(256, 3, { ...half, wrapS: THREE.RepeatWrapping }); this.glow = { tGlow: { value: this.glowRT.texture }, uGlow: { value: 1 } }; this.feed = new THREE.WebGLRenderTarget(FEED[0], FEED[1], { type: THREE.HalfFloatType });
		this.cam = new THREE.OrthographicCamera(0, SHEET_W, height, 0, -1, 1); const C = (c: string): THREE.Color => new THREE.Color(c), adv = new Float32Array(GLYPHS.length * GLYPH_SETS.length);
		this.U = {
			tSpon: { value: this.spon.texture }, tGlyph: { value: this.glyphs.texture }, tWords: { value: this.words.texture }, tCrest: { value: this.crests.texture }, tSponSdf: { value: sdfTexture(this.spon.canvas) }, tGlyphSdf: { value: sdfTexture(this.glyphs.canvas) },
			uPal: { value: SPONSORS.flatMap((s) => [C(s.bg), C(s.fg), C(s.accent)]) }, uIdent: { value: SPONSORS.map((s) => IDENTITY[s.id]) }, uAdv: { value: adv }, uKin: { value: new Float32Array(20) }, uKin2: { value: new Float32Array(12) }, uKinInfo: { value: V4() }, uKin2Info: { value: V4() }, uWordW: { value: this.words.widths },
			uTime: { value: 0 }, uKeep: { value: V4() }, uGame: { value: V4() }, uMoodL: { value: V4(0, 0, 0, -1) }, uTake: { value: V4() }, uTakeB: { value: V4() }, uTakeC: { value: [C("#fff"), C("#fff"), C("#fff")] }, uTakeL: { value: V4() }, uShot: { value: V4() }, uBall: { value: V4() }, uClub: { value: this.colours.map(C) }, uNear: { value: [1, 1, 1, 0, 0] }, tFeed: { value: this.feed.texture }, uFeed: { value: 0 }, uCosmic: { value: 0 },
		};
		const paint = new THREE.ShaderMaterial({ uniforms: this.U, vertexShader: SHOW_VERTEX, fragmentShader: SHOW_FRAGMENT, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
		for (const seg of segs) { const mesh = new THREE.Mesh(quadGeometry(seg), paint); mesh.frustumCulled = false; this.scene.add(mesh); this.quads.push({ mesh, seg }); }
		const size = new THREE.Vector2(SHEET_W, height); this.face = new THREE.ShaderMaterial({ uniforms: { tShow: { value: this.sheet.texture }, uSize: { value: size }, uBright: { value: 1.3 }, uFace: { value: 1 } }, vertexShader: BOARD_VERTEX, fragmentShader: BOARD_FRAGMENT, side: THREE.DoubleSide });
		for (const kind of Object.keys(KIND) as Seg["kind"][]) { const o = new THREE.Mesh(boardGeometry(segs.filter((s) => s.kind === kind), height), this.face); o.name = `led-${kind}`; if (kind !== "blade") o.layers.enable(REFLECT_LAYER); this.group.add(o); }
		const rect = (kind: Seg["kind"]): THREE.Vector4[] => segs.filter((s) => s.kind === kind).map((s) => V4(s.x, s.y, s.w, s.h)); const gm = new THREE.ShaderMaterial({ uniforms: { tShow: { value: this.sheet.texture }, uSize: { value: size }, uCop: { value: rect("coping") }, uFas: { value: rect("fascia") }, uEdge: { value: new THREE.Vector2(GATE, Math.PI - 2 * GATE) } }, vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }", fragmentShader: GLOW_FRAGMENT, depthTest: false, depthWrite: false });
		const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gm); q.frustumCulled = false; this.glowScene.add(q); this.advance();
		// The kit draws in whatever face the browser has until its own arrive, then everything drawn is drawn again.
		this.ready = loadLedFonts("led/").then(() => { this.spon.redraw(); this.glyphs.redraw(); this.words.redraw(); this.crests.redraw(); this.advance(); this.kin = ""; for (const [k, c] of [["tSponSdf", this.spon.canvas], ["tGlyphSdf", this.glyphs.canvas]] as const) { this.U[k].value.dispose(); this.U[k].value = sdfTexture(c); } });
	}
	private advance(): void { this.glyphs.adv.forEach((a, i) => (this.U.uAdv.value as Float32Array).set(a, i * GLYPHS.length)); }
	private crestsOf(): ReturnType<typeof crestAtlas> { const c = this.colours; return crestAtlas([0, 1].map((s) => ({ name: this.names.club[s], short: this.names.abbrev[s], kit: { jersey: c[s * 3], trim: c[s * 3 + 1], ink: c[s * 3 + 2] } }))); }
	/** Tonight's clubs, in what they are wearing. */
	fixture(home: Club, away: Club, kits: [Kit, Kit]): void {
		this.names = { club: [home.name, away.name], abbrev: [home.abbrev, away.abbrev] }; const second = (k: Kit): string => (k.b === k.a ? k.shorts : k.b); this.colours = kits.flatMap((k) => [k.a, second(k), ink(k.a)]); (this.U.uClub.value as THREE.Color[]).forEach((c, i) => c.set(this.colours[i]));
		this.crests.texture.dispose(); this.crests = this.crestsOf(); this.U.tCrest.value = this.crests.texture;
	}
	/** Does the camera see the crown, and so is it worth pointing another at the match for its pictures? */
	sees(cam: THREE.Camera): boolean { this.look(cam); return this.frustum.intersectsSphere(this.ball.crown); }
	private look(cam: THREE.Camera): void { cam.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); }
	private set(s: Show): void {
		const U = this.U, k = s.take, a = k ? (k.side === 1 ? 3 : 0) : 0, c = this.colours; U.uTime.value = s.clock % 7200; U.uCosmic.value = this.cosmic; U.uKeep.value.set(s.heading, s.rate, s.open, 0); U.uGame.value.set(s.score[0], s.score[1], s.left, s.owner); U.uMoodL.value.set(s.mood[0], s.mood[1], s.calm, s.count);
		U.uShot.value.set(s.shot?.k ?? 0, s.shot?.from ?? 0, s.shot?.u ?? 0, s.shot?.side ?? 0); const near = s.ball ? THREE.MathUtils.smoothstep(s.ball.r, 11, 17.2) : 0; U.uBall.value.set(s.ball?.bearing ?? 0, s.ball?.r ?? 0, near, 0);
		U.uTake.value.set(k ? TAKE[k.kind] : 0, k?.age ?? 0, k ? k.dur - k.age : 0, k?.kind === "walk" ? 60 : WAVE); U.uTakeB.value.set(k?.origin ?? 0, k?.side ?? -1, 0, 0);
		const tc = U.uTakeC.value as THREE.Color[]; if (k && k.side >= 0) tc.forEach((q, i) => q.set(c[a + i])); else { tc[0].set("#ef6a12"); tc[1].set("#8cc6e7"); tc[2].set("#ffffff"); }
		this.words.draw([{ text: this.names.club[0], font: "kanit" }, { text: this.names.club[1], font: "kanit" }, { text: this.names.abbrev[0], font: "kanit" }, { text: this.names.abbrev[1], font: "kanit" }, { text: s.fact, font: "teko" }, k?.top ? { text: k.top } : null, k?.foot ? { text: k.foot } : null, { text: "GYRE LEAGUE", font: "syncopate" }, { text: "COSMIC NIGHT", font: "monoton" }, s.turn ? { text: TURN(s.turn) } : null]);
		const hero = k?.hero ?? "", set = k?.kind === "foul" || k?.kind === "off" ? 3 : k?.kind === "turn" ? 2 : 0, key = `${set}${hero}`; if (key !== this.kin) { this.kin = key; const codes = this.glyphs.codes(hero).slice(0, 20), arr = U.uKin.value as Float32Array; arr.fill(0); codes.forEach((v, i) => { arr[i] = v; }); U.uKinInfo.value.set(codes.length, set, this.glyphs.width(hero.slice(0, 20), set), 0); }
		const w = U.uKinInfo.value.z * 0.76 + 0.2, at = 0.5 + w + 0.6; U.uTakeL.value.set(w, at, at + Math.max(this.words.widths[5], this.words.widths[6]) * 0.4 + 1.6, 0);
	}
	/** Paint what this camera can see, and the glow. `house` is how high the hall's own lights are. */
	paint(s: Show, cam: THREE.Camera, house: number, pictures: boolean): void {
		this.set(s); this.look(cam); const crown = this.frustum.intersectsSphere(this.ball.crown), R = this.renderer, was = R.getRenderTarget(), auto = R.autoClear, U = this.U; U.uFeed.value = pictures ? 1 : 0; for (let i = 0; i < 3; i++) U.uNear.value[i] = this.solid ? 1 : 0;
		// The coping and the fascia light the room whether or not they are in shot, so they are always painted.
		for (const { mesh, seg } of this.quads) { if (seg.kind === "crown" || seg.kind === "oculus") mesh.visible = crown; else if (seg.kind === "blade") { const b = (seg.b0 + seg.b1) / 2, L = LANES.blade; this.ball.blade.center.set(Math.sin(b) * L.r, L.y + L.h / 2, -Math.cos(b) * L.r); this.ball.blade.radius = 2.4; mesh.visible = this.frustum.intersectsSphere(this.ball.blade); } }
		R.autoClear = false; R.setRenderTarget(this.sheet); R.render(this.scene, this.cam); R.setRenderTarget(this.glowRT); R.render(this.glowScene, this.flat); R.setRenderTarget(was); R.autoClear = auto;
		// With the house down the eye opens: the same lamps carry further.
		this.glow.uGlow.value = 2.3 - 1.3 * house - 0.9 * this.cosmic; this.face.uniforms.uBright.value = 1.3 - 0.35 * this.cosmic; this.face.uniforms.uFace.value = 0.2 + 0.8 * house;
	}
}
