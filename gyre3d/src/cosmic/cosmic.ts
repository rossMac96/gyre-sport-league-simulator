/**
 * Cosmic night: the hall as a bowling alley leaves it after nine. House lights out, blacklight on, and everything that was
 * painted for it glowing.
 *
 * It is a way of lighting a match, not a kind of match: nothing here reaches the engine, the same code and clubs play the
 * same game, and it can be thrown on in the middle of one. In daylight every part of it costs a branch.
 */
import * as THREE from "three";
import type { V3 } from "../camera/lenses";
import type { Film } from "../film/film";
import type { Show } from "../led/show";
import type { Stage } from "../render/stage";
import type { Ball } from "../venue/ball";
import type { Floor } from "../venue/floor";
import type { Hall } from "../venue/hall";
import type { Keep } from "../venue/keep";
import type { Squad } from "../athlete/squad";
import type { Night } from "../world";
import { change, deskAt, MOVERS, PHRASE, type Desk, type RGB } from "./desk";
import { Fixtures } from "./fixtures";
import { CZ_CARPET, uvPaint } from "./glsl";
import { GLOW_OFFICIAL, PIGMENTS } from "./palette";
import { marksAt, Phosphor, SPAN } from "./phosphor";

type U = Record<string, { value: any }>;
const vec4 = (x = 0, y = 0, z = 0, w = 0): { value: THREE.Vector4 } => ({ value: new THREE.Vector4(x, y, z, w) }), three = (n: number): { value: THREE.Vector3[] } => ({ value: Array.from({ length: n }, () => new THREE.Vector3()) });
/** Made before anything it lights, since the hall and its crowd are built with these in hand. */
export const cosmicUniforms = (): U => ({ uCos: vec4(), uMir: vec4(), uMovP: three(MOVERS), uMovD: three(MOVERS), uMovC: three(MOVERS), uOrb: vec4(), uOrbC: { value: new THREE.Color(1, 1, 0.4) }, uStand: vec4(), uStandT: vec4(), uStandC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, uStandB: vec4(0, 0, -1, -1), tStand: { value: null } });

const lin = (c: string): RGB => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
const OFFICIAL = new THREE.Color(PIGMENTS.white).multiplyScalar(0.5), BALL = new THREE.Color(PIGMENTS.lime);
export interface Room { stage: Stage; hall: Hall; keep: Keep; floor: Floor; squad: Squad; ball: Ball; glow: U }

/** The floor's ultraviolet artwork. It is under the varnish in daylight too, and nobody knows. */
const FLOOR_ART = /* glsl */`uniform sampler2D tPhos; ${CZ_CARPET}
float czBand(float r,float a,float b){ float w=fwidth(r)*.8; return smoothstep(a-w,a+w,r)*(1.-smoothstep(b-w,b+w,r)); }
vec3 czFloor(vec3 w){
 float r=length(w.xz), b=atan(w.x,-w.z), a=b-uHead; vec3 c=vec3(0.);
 // A galaxy in the Cinder. It is thrown from the crown, and turns with the Keep.
 if(r<8.2){ vec2 q=vec2(sin(a),cos(a))*r; float swirl=a+2.6*log(max(r,.7)); float arm=pow(.5+.5*cos(2.*swirl),2.4), dust=czn(q*.9+4.)*.6+czn(q*2.7)*.4; float core=exp(-(r-1.2)*.42), fall=smoothstep(8.05,5.6,r)*smoothstep(1.4,1.9,r); vec3 g=mix(vec3(.10,.05,.62),vec3(.95,.07,.62),core*.9+.25*dust)*(.10+.62*arm*(.35+dust))*(.45+.8*core); g+=vec3(.05,.55,.95)*pow(arm,3.)*dust*.34;
  vec2 sg=q*3.1; vec4 h=czh4(floor(sg)); vec2 sp=fract(sg)-.5-(h.xy-.5)*.7; float sw=fwidth(sg.x)+fwidth(sg.y); g+=mix(vec3(.6,.8,1.6),vec3(1.5,1.,.5),h.z)*(1.-smoothstep(.03,.05+sw,length(sp)))*step(.72,h.w)*(.5+.5*sin(uCos.w*(1.+h.x*2.)+h.y*40.))*(1.-smoothstep(.2,.7,sw)); c+=g*fall*.62; }
 // The lines keep their meanings, and each its own ink.
 c+=vec3(1.5,.10,.05)*czBand(r,1.43,1.52)+vec3(1.5,.55,.03)*czBand(r,2.93,3.02)*.95+vec3(.04,1.15,1.45)*czBand(r,7.90,8.03)*1.05; float dash=step(.5,fract(b/6.2831853*60.)); c+=vec3(.75,1.4,.05)*czBand(r,14.93,15.04)*dash;
 float hx=abs(fract((w.x+w.z)*4.2)-.5),hy=abs(fract((w.x-w.z)*4.2)-.5),hw=fwidth(w.x)*4.2+.001; c+=vec3(1.3,.06,.10)*.55*max(1.-smoothstep(.055,.055+hw,hx),1.-smoothstep(.055,.055+hw,hy))*(1.-step(1.45,r))*step(1.2,r);
 // Out in the Field the carpet is thin, so that a shirt is always the brightest thing near it; past the last line it is not.
 if(r>8.1){ float edge=smoothstep(15.6,16.2,r); vec3 k=czCarpet(w.xz,mix(1.55,1.05,step(16.05,r)),mix(.40,.92,step(16.05,r))); c+=k*mix(.17*smoothstep(8.1,9.4,r)*(1.-.5*smoothstep(13.8,14.8,r)),.52,edge); float hr=b/6.2831853*12., k0=floor(hr+.5), lx=(hr-k0)/12.*6.2831853*r; c+=vec3(.30,.12,1.4)*(1.-smoothstep(.012,.012+fwidth(lx),abs(lx)))*step(.5,fract(r*2.5))*step(8.1,r)*step(r,14.9)*.6;
  float ly=r-17.12, kk=mod(k0+12.,12.); vec2 q=vec2(lx/.52+.5,ly/.52+.5); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float n=textureGrad(tNum,vec2((kk+q.x)/12.,q.y),dFdx(vec2(lx/.52/12.,ly/.52)),dFdy(vec2(lx/.52/12.,ly/.52))).r; c=mix(c*.15,kk<.5?vec3(1.6,.55,.03):vec3(1.2,1.3,1.6),n); } }
 return c; }`;
const FLOOR_GLOW = /* glsl */`czP=vW; czN=vec3(0.,1.,0.); czF=czFloor(vW); vec2 pq=vec2(vW.x,-vW.z)/${(2 * SPAN).toFixed(1)}+.5; vec3 ph=texture2D(tPhos,vec2(pq.x,1.-pq.y)).rgb; czF*=1.-.55*clamp(dot(ph,vec3(.5)),0.,1.); czL=ph*2.3; float rr=length(vW.xz), bb=atan(vW.x,-vW.z), dd=abs(czWrap(bb-uHead)); czL+=vec3(1.7,.62,.05)*(1.-smoothstep(.02,.02+fwidth(dd)*rr*1.2+.012,abs(dd-.62832)*rr))*smoothstep(1.3,2.4,rr)*(1.-smoothstep(15.6,16.,rr))*uCone*.8;
 czA*=2.2; // varnish, under a lamp that is all colour`;

export class Cosmic {
	readonly group = new THREE.Group(); private readonly fixtures: Fixtures; private readonly phosphor: Phosphor; desk: Desk | null = null;
	private readonly words: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string }; private readonly ink: THREE.Color[] = []; private glow: [RGB, RGB] = [lin(PIGMENTS.aqua), lin(PIGMENTS.orange)];
	/** Lights that hold still, for anyone who asked their machine for less movement. */
	quiet = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	constructor(private readonly U: U, private readonly room: Room) {
		const { hall, floor, squad, ball, keep, glow, stage } = room, P = hall.paint; this.fixtures = new Fixtures(U, glow, hall.ribs, hall.lip); this.phosphor = new Phosphor(stage.renderer); this.group.add(this.fixtures.group); this.group.visible = false;
		const canvas = document.createElement("canvas"); canvas.width = 448; canvas.height = 152; this.words = { canvas, tex: new THREE.CanvasTexture(canvas), text: "" }; this.words.tex.generateMipmaps = false; this.words.tex.minFilter = THREE.LinearFilter; U.tStand.value = this.words.tex;
		uvPaint(floor.mesh.material as THREE.Material, { ...U, tPhos: { value: this.phosphor.target.texture } }, { key: "floor", decl: FLOOR_ART, glow: FLOOR_GLOW, lamps: true });
		uvPaint(squad.material, U, { key: "athlete", glow: "czF=gFlu*1.35; czL=gOwn+gFlu*.20; { float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); czL+=vec3(.22,.07,.85)*rim*.55; }", lamps: true });
		uvPaint(ball.mesh.material as THREE.Material, U, { key: "ball", glow: "czF=gBall*.7; czL=gBall*.95;" });
		uvPaint(keep.body, { ...U, uHeadK: keep.beat }, { key: "keep", lamps: true, glow: /* glsl */`float ka=atan(vO.x,vO.z), kt=uCos.w; vec2 kq=vec2(ka/6.2831853*24.,vO.y); float kl=1.-smoothstep(.02,.05+fwidth(kq.x),min(fract(kq.x),1.-fract(kq.x))), up=pow(.5+.5*cos(6.2831853*(vO.y*.8-kt*.5+czh(vec2(floor(kq.x+.5),2.))*.35)),7.);
  czL=vec3(.08,.75,1.35)*kl*(.10+1.15*up)*step(.06,vO.y)*step(vO.y,1.99); czL+=vec3(1.4,.08,.95)*(1.-smoothstep(.010,.018,abs(vO.y-1.05)))*1.2+vec3(1.5,.5,.03)*(1.-smoothstep(.022,.032,abs(vO.y-.445)))*1.3; if(vO.y>1.995){ float kr=length(vO.xz); czL=vec3(.30,.10,1.2)*(1.-smoothstep(.012,.03,abs(fract(kr*5.-kt*.25)-.5)/5.))*.8; } czA*=.5;` });
		// ---- the building ----
		uvPaint(P.walk, U, { key: "walk", decl: CZ_CARPET, lamps: true, glow: "czF=czCarpet(czP.xz,1.05,.94)*.62;" });
		uvPaint(P.pad, U, { key: "pad", glow: "czF=vec3(1.45,1.0,.03)*smoothstep(.25,.6,czA.r)*.62; czA*=.6;" });
		uvPaint(P.cap, U, { key: "cap", glow: "czF=vec3(.10,.95,1.35)*.60; czA*=.5;" });
		uvPaint(P.bowl, U, { key: "bowl", glow: "czA*=1.6; { float r=length(czP.xz); czF=vec3(.35,.06,.95)*.10*smoothstep(.3,.9,1.-abs(czN.y)); if(r<21.75&&czP.y<1.97) czF=vec3(.0); }" });
		uvPaint(P.back, U, { key: "back", glow: "czA*=.6;" });
		uvPaint(P.seats, U, { key: "seats", lambert: true, glow: "czF=vec3(.16,.05,.75)*.16;" });
		// The steps are edged, and the edges run up the aisles a flight to the bar.
		uvPaint(P.steps, U, { key: "steps", glow: "{ float r=length(czP.xz), v=(r-22.)/16.5; czF=mix(vec3(.05,.9,1.3),vec3(1.3,.08,.9),v)*(.14+.9*pow(.5+.5*cos(6.2831853*(v*1.5-uCos.w*.5)),5.)); czA*=.35; }" });
		uvPaint(P.rails, U, { key: "rails", glow: "czF=vec3(1.5,.95,.03)*.75;" });
		uvPaint(P.wall, U, { key: "wall", glow: "{ float b=atan(czP.x,-czP.z)/6.2831853*72., y=czP.y; float z=abs(abs(fract(b)-.5)*1.7-(y-13.55)*.62); czF=czHue(b/36.)*(1.-smoothstep(.03,.05+fwidth(z),z))*.55; czA*=.35; }" });
		uvPaint(P.timber, U, { key: "timber", glow: "czA*=.55;" }); uvPaint(P.pale, U, { key: "pale", glow: "czF=vec3(.45,.5,1.2)*.22;" }); uvPaint(P.bench, U, { key: "bench", glow: "czF=vec3(.05,.5,1.5)*.5;" }); uvPaint(P.table, U, { key: "table", glow: "czF=vec3(1.5,.36,.03)*.20; czA*=.4;" });
		// The roof is a planetarium: painted stars and a band of dust, thrown round by the projector once in ten minutes.
		uvPaint(P.shell, U, { key: "shell", glow: /* glsl */`{ float t=uCos.w*.0105; vec2 p=mat2(cos(t),sin(t),-sin(t),cos(t))*czP.xz; float band=exp(-pow((p.x*.72+p.y*.35+3.*czn(p*.12))*.085,2.)), dust=czn(p*.16+9.)*.55+czn(p*.42)*.30+czn(p*1.1)*.15; vec3 c=mix(vec3(.05,.03,.42),vec3(.85,.10,.75),smoothstep(.35,.8,dust))*band*smoothstep(.22,.75,dust)*1.15+vec3(.02,.35,.62)*smoothstep(.50,.85,czn(p*.09+30.))*dust*.55; c+=vec3(.020,.010,.085);
  for(int i=0;i<2;i++){ float k=i==0?.62:1.7; vec2 q=p*k+float(i)*17.; vec4 h=czh4(floor(q)); vec2 d=fract(q)-.5-(h.xy-.5)*.75; float w=fwidth(q.x)+fwidth(q.y), l=length(d), on=step(i==0?.70:.52,h.w)*(.55+.45*sin(uCos.w*(.6+2.*h.x)+h.y*50.)); c+=mix(vec3(.55,.8,1.7),vec3(1.7,1.1,.6),h.z)*on*(exp(-l*l*(i==0?520.:300.))*1.6+(i==0?exp(-abs(d.x)*60.)*exp(-abs(d.y)*9.)+exp(-abs(d.y)*60.)*exp(-abs(d.x)*9.):0.)*.55)*(1.-smoothstep(.35,.9,w)); } czF=vec3(0.); czL=c*.80; czA*=.25; }` });
	}
	/** Dress both sides for the light. */
	fixture(N: Night): void {
		const kit = N.wear.cosmic; this.glow = [lin(kit[0].a), lin(kit[1].a)]; const S = this.U.uStandC.value as THREE.Color[]; S[0].set(kit[0].a); S[1].set(kit[1].a); this.ink.length = 0; N.players.forEach((p, i) => { this.room.squad.glow(i, kit[p.side], N.looks[i].number + i * 7); this.ink.push(new THREE.Color(kit[p.side].a)); }); for (let r = N.looks.length - 3; r < N.looks.length; r++) this.room.squad.glow(r, GLOW_OFFICIAL, r); const cu = this.room.hall.crowd.uniforms; cu.uGlowH.value.set(kit[0].a); cu.uGlowA.value.set(kit[1].a);
	}
	private say(text: string): void {
		if (text === this.words.text) return; this.words.text = text; const { canvas: c, tex } = this.words, x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "760 150px 'Archivo Variable'"; x.letterSpacing = "9px"; const w = Math.max(1, x.measureText(text).width), k = Math.min(1.25, (c.width * 0.86) / w); x.save(); x.translate(c.width / 2, c.height / 2 + 6); x.scale(k, 0.92); x.fillText(text, 0, 0); x.restore(); tex.needsUpdate = true;
	}
	/** `m` is the changeover (0 house lights, 1 cosmic); `t` a film second, or null in an empty hall. Returns how high the house is and how strong the ultraviolet. */
	set(m: number, show: Show, house: number, N: Night | null, t: number | null, ball: THREE.Vector3 | null): { house: number; uv: number } {
		const c = change(m), U = this.U; this.group.visible = m > 0; if (m <= 0) { U.uCos.value.set(0, 0, 0, 0); U.uMir.value.y = 0; this.desk = null; this.room.ball.cosmic = 0; this.room.keep.cosmic(0); return { house, uv: 0 }; }
		// The walk-out is darker still, so that the sticks and the boards have it to themselves.
		const uv = c.uv * (0.45 + 0.55 * house), F = N && t !== null && N.film.frames > 2 ? N.film : null, on = !!ball && !!F, at: V3 | null = on ? [ball!.x, ball!.y, ball!.z] : null, d = this.desk = deskAt(show, at, on ? this.behind(F!, t!) : null, this.glow, this.quiet), rig = c.rig, k = show.take;
		U.uCos.value.set(uv, rig, d.pulse, show.clock % 7200); U.uMir.value.set(d.mirror.turn % (Math.PI * 2), d.mirror.k * rig * 1.05, c.drop, 0); d.movers.forEach((b, i) => { U.uMovP.value[i].set(...b.from); U.uMovD.value[i].set(...b.dir); U.uMovC.value[i].set(b.col[0] * b.k, b.col[1] * b.k, b.col[2] * b.k).multiplyScalar(i % 3 === 0 && on ? 0.30 : 0.85); });
		U.uOrb.value.set(ball?.x ?? 0, ball?.y ?? -9, ball?.z ?? 0, on ? 0.75 + 0.9 * (show.shot?.k ?? 0) : 0); U.uOrbC.value.copy(BALL);
		U.uStand.value.set(d.look, d.u, show.heading, show.open * rig); U.uStandB.value.set(show.mood[0], show.mood[1], show.count, k?.side ?? -1); const S = U.uStandC.value as THREE.Color[]; U.uStandT.value.set(k ? 1 : 0, k?.age ?? 0, k ? Math.min(9, k.dur - k.age) : 0, k?.origin ?? 0);
		if (k) { if (k.kind === "foul" || k.kind === "off") { S[2].setRGB(1.5, 0.03, 0.02); S[3].setRGB(1.5, 0.9, 0.8); } else if (k.side >= 0) { S[2].copy(S[k.side as 0 | 1]); S[3].setRGB(1.3, 1.3, 1.6); } else { S[2].setRGB(0.4, 0.08, 1.5); S[3].setRGB(1.6, 0.7, 0.1); } this.say(k.kind === "walk" ? (k.side < 0 ? "COSMIC" : N!.names.abbrev[k.side as 0 | 1]) : k.kind === "two" ? "TWO!" : k.kind === "score" ? "SCORE" : k.kind === "block" ? "NO!" : k.kind === "turn" ? "TURN" : k.kind === "win" ? N!.names.abbrev[k.side === 1 ? 1 : 0] : "FOUL"); }
		const cam = this.room.stage.camera; this.fixtures.set(d, cam, this.room.stage.canvas.height, c.drop); this.room.ball.cosmic = c.uv; this.room.keep.cosmic(c.uv);
		if (F) { this.phosphor.draw(marksAt(F, N!.tracks, t!), (r) => (r < 0 ? BALL : this.ink[r] ?? OFFICIAL)); this.paper(F, t!, show, N!); } else { this.phosphor.draw([], () => OFFICIAL); this.fixtures.throwPaper(-1, 0, S[0], S[1]); }
		return { house: house * c.house, uv };
	}
	/** Where the operators of the follow spots are pointing: at the ball, a little late and a little smoothly. */
	private behind(F: Film, t: number): V3 { let x = 0, z = 0, w = 0; const lo = F.sceneStart(t); for (let i = 0; i < 14; i++) { const b = F.ball(Math.max(lo, t - i * 0.045 + 0.12)), g = 1 - i / 15; if (!b.visible) continue; x += b.x * g; z -= b.y * g; w += g; } return w > 0 ? [x / w, 0.4, z / w] : [0, 0.4, 0]; }
	private paper(F: Film, t: number, show: Show, N: Night): void {
		const kit = N.wear.cosmic, win = show.take?.kind === "win" ? show.take : null, ev = win ? null : F.eventsBetween(t - 10, t).reverse().find((e) => e.kind === "score"), s = win ? win.side : ev?.kind === "score" ? (ev.side === "home" ? 0 : 1) : 0, k = kit[s === 1 ? 1 : 0], age = win ? win.age % (PHRASE * 0.625) : ev ? t - ev.film : -1;
		this.fixtures.throwPaper(age, win ? 2 : ev?.kind === "score" ? ev.points : 0, new THREE.Color(k.a), new THREE.Color(k.b));
	}
	/** Beams in front of a lens that is standing in the Keep, or hanging in the rig, are only fog. */
	beams(on: boolean): void { this.fixtures.beams(on); }
}
