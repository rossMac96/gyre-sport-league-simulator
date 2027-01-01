/**
 * Five and a half thousand people in one draw call.
 *
 * Each is a small lofted figure whose sitting, rising, clapping and arm-raising is worked
 * out in the vertex shader from a few numbers: how lively this person is, who they
 * support, and how loud the hall is for each side.
 */
import * as THREE from "three";
import { stream } from "../athlete/look";
import { CZ_LIGHT, CZ_STANDS, CZ_TOOLS } from "../cosmic/glsl";
import { GLOW_LOOKUP } from "../led/glsl";

export interface Seat { x: number; y: number; z: number; yaw: number; section: number }

const loft = (rings: [number, number, number, number, number][], sides: number, part: number, out: { p: number[]; a: number[]; i: number[] }): void => {
	const o = out.p.length / 3; for (const [x, y, z, rx, rz] of rings) for (let k = 0; k < sides; k++) { const t = (k / sides) * Math.PI * 2; out.p.push(x + Math.cos(t) * rx, y, z + Math.sin(t) * rz); out.a.push(part); }
	for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < sides; k++) { const a = o + r * sides + k, b = o + r * sides + ((k + 1) % sides), c = a + sides, d = b + sides; out.i.push(a, c, b, b, c, d); }
};
const figure = (): THREE.InstancedBufferGeometry => {
	const o = { p: [] as number[], a: [] as number[], i: [] as number[] };
	loft([[0, -0.02, 0, 0.165, 0.125], [0, 0.14, 0, 0.15, 0.12], [0, 0.29, 0.005, 0.162, 0.125], [0, 0.39, 0, 0.172, 0.112], [0, 0.445, -0.005, 0.158, 0.092], [0, 0.485, -0.005, 0.115, 0.072], [0, 0.515, 0, 0.058, 0.056], [0, 0.55, 0.005, 0.048, 0.05]], 9, 0, o);        // trunk from the seat up
	loft([[0, 0.52, 0.01, 0.045, 0.05], [0, 0.59, 0.015, 0.075, 0.085], [0, 0.67, 0.01, 0.085, 0.10], [0, 0.745, 0, 0.065, 0.08], [0, 0.775, 0, 0.012, 0.015]], 7, 1, o); // head
	for (const s of [1, -1]) { loft([[s * 0.165, 0.475, 0, 0.018, 0.02], [s * 0.185, 0.45, 0, 0.05, 0.052], [s * 0.20, 0.38, 0, 0.054, 0.056], [s * 0.195, 0.18, 0.015, 0.045, 0.047], [s * 0.18, -0.02, 0.03, 0.036, 0.036], [s * 0.18, -0.05, 0.035, 0.03, 0.036], [s * 0.18, -0.11, 0.04, 0.034, 0.024], [s * 0.18, -0.15, 0.04, 0.012, 0.014]], 6, s > 0 ? 2 : 3, o); loft([[s * 0.09, 0.03, 0.0, 0.075, 0.075], [s * 0.095, -0.38, 0, 0.058, 0.06], [s * 0.095, -0.80, 0, 0.04, 0.045]], 5, 4, o); }
	// A scarf between two raised hands, for the few who brought one.
	{ const b = o.p.length / 3; for (let i = 0; i <= 8; i++) for (const y of [0, 0.17]) { o.p.push((i / 8 - 0.5) * 1.05, y, 0); o.a.push(5); } for (let i = 0; i < 8; i++) { const a = b + i * 2; o.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
	// A foam light stick in the right hand. In daylight it is folded away to nothing.
	loft([[0.18, -0.09, 0.045, 0.012, 0.012], [0.18, -0.12, 0.045, 0.034, 0.034], [0.18, -0.55, 0.045, 0.034, 0.034], [0.18, -0.575, 0.045, 0.012, 0.012]], 5, 6, o);
	const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(o.a, 1)); g.setIndex(o.i); g.computeVertexNormals(); return g;
};
const COATS = ["#26323d", "#3b4650", "#5a6670", "#8a949b", "#c9ced0", "#1c2733", "#6b4a34", "#a58a68", "#39543f", "#7a2f33", "#2d4f7a", "#d6d0c2", "#101418", "#4b3f5c"], SKINS = ["#f0c8a8", "#dca27a", "#b97a52", "#875336", "#553222"], HAIRS = ["#17120f", "#2b1d14", "#5b3c22", "#7a5230", "#1c1512", "#6a6460", "#3a281c", "#a3a09a"];

export class Crowd {
	readonly mesh: THREE.Mesh; readonly flags: THREE.Mesh; readonly uniforms: Record<string, { value: any }>;
	private readonly coat: THREE.InstancedBufferAttribute; private readonly fan: Float32Array; private readonly plain: Float32Array;
	constructor(seats: readonly Seat[], glow: Record<string, { value: any }>, cosmic: Record<string, { value: any }>) {
		const g = figure(), n = seats.length, pos = new Float32Array(n * 4), look = new Float32Array(n * 4), coat = new Float32Array(n * 3), skin = new Float32Array(n * 3), hair = new Float32Array(n * 3), r = stream("crowd"), c = new THREE.Color(); this.fan = new Float32Array(n); this.plain = new Float32Array(n * 3);
		seats.forEach((s, i) => { pos.set([s.x + (r() - 0.5) * 0.08, s.y, s.z + (r() - 0.5) * 0.08, s.yaw + (r() - 0.5) * 0.25], i * 4);
			// Home fills the north bowl, the visitors a block of the south, everyone else is there for the sport.
			const south = s.z > 0, away = south && Math.abs(Math.atan2(s.x, s.z)) < 0.62, f = away ? (r() < 0.86 ? 2 : 0) : r() < (south ? 0.35 : 0.72) ? 1 : 0; this.fan[i] = f; look.set([r(), 0.35 + r() * 0.65, f, 0.9 + r() * 0.2], i * 4);
			c.set(COATS[(r() * COATS.length) | 0]); this.plain.set([c.r, c.g, c.b], i * 3); c.set(SKINS[(r() * SKINS.length) | 0]); skin.set([c.r, c.g, c.b], i * 3); c.set(HAIRS[Math.min(HAIRS.length - 1, (r() * 8.4) | 0)]); hair.set([c.r, c.g, c.b], i * 3); });
		coat.set(this.plain); this.coat = new THREE.InstancedBufferAttribute(coat, 3);
		g.setAttribute("iPos", new THREE.InstancedBufferAttribute(pos, 4)); g.setAttribute("iLook", new THREE.InstancedBufferAttribute(look, 4)); g.setAttribute("iCoat", this.coat); g.setAttribute("iSkin", new THREE.InstancedBufferAttribute(skin, 3)); g.setAttribute("iHair", new THREE.InstancedBufferAttribute(hair, 3)); g.instanceCount = n;
		const U = this.uniforms = { uT: { value: 0 }, uHome: { value: 0.1 }, uAway: { value: 0.1 }, uAll: { value: 0.1 }, uBall: { value: new THREE.Vector3() }, uEye: { value: new THREE.Vector3() }, uHomeCol: { value: new THREE.Color("#456") }, uAwayCol: { value: new THREE.Color("#654") }, uHouse: { value: 1 }, uGlowH: { value: new THREE.Color("#14ecff") }, uGlowA: { value: new THREE.Color("#ff7d14") } }; this.flags = this.banners(seats);
		const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
		m.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, U, glow, cosmic);
			s.vertexShader = s.vertexShader.replace("#include <common>", /* glsl */`#include <common>
attribute float aPart; attribute vec4 iPos; attribute vec4 iLook; attribute vec3 iCoat; attribute vec3 iSkin; attribute vec3 iHair; uniform float uT; uniform float uHome; uniform float uAway; uniform float uAll; uniform vec3 uBall; uniform vec3 uEye; uniform vec3 uHomeCol; uniform vec3 uAwayCol; varying vec3 vCol; varying vec3 vLit; varying vec3 vFlu; varying vec3 vOwn; uniform vec3 uGlowH; uniform vec3 uGlowA; ${GLOW_LOOKUP}${CZ_TOOLS}${CZ_LIGHT}${CZ_STANDS}
mat2 rt(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }`)
				.replace("#include <beginnormal_vertex>", /* glsl */`
 float mood=iLook.z<.5?uAll:(iLook.z<1.5?uHome:uAway); mood=clamp(mood*1.25-iLook.x*.55,0.,1.); float T=uT*(5.+iLook.y*3.)+iLook.x*40.;
 float stand=smoothstep(.25,.65,mood), up=smoothstep(.45,.85,mood), clap=smoothstep(.08,.25,mood)*(1.-up); float hop=abs(sin(T*.9))*.10*smoothstep(.6,1.,mood);
 bool stick=aPart>5.5; float dark=step(.001,uCos.x), wave=dark*step(iLook.x*.999,.86);
 vec3 q=position, nn=normal; float lean=mix(.12+.05*sin(T*.07),.0,stand);
 if(aPart>1.5&&aPart<3.5||stick){ float sg=aPart<2.5||stick?1.:-1.; vec3 sh=vec3(sg*.20,.46,0.); q-=sh; float d=clamp(-q.y/.6,0.,1.); float raise=mix(mix(.55,1.15,clap),2.75+.25*sin(T+sg),up); float sway=sin(uCos.w*3.14159265+iPos.x*.16+iLook.x*1.1); if(sg>0.) raise=mix(raise,2.35+.35*stand+.28*sway,wave); q.yz=rt(-raise)*q.yz; nn.yz=rt(-raise)*nn.yz; q.x-=sg*d*mix(.10,mix(.10+.07*sin(T*1.6),-.10,up),max(clap,up))*(sg>0.?1.-wave:1.); if(sg>0.) q.xy=rt(.30*sway*wave)*q.xy; if(clap<.1&&up<.1){ q.y-=d*.05; } q+=sh; }
 bool scarf=aPart>4.5&&!stick; if(scarf){ float has=step(.5,iLook.z)*step(.86,fract(iLook.x*37.7)); float w=position.x; q.y=mix(.30,1.00,up)-w*w*mix(.5,.35,up)+(position.y-.08)+.02*sin(T*1.3+w*7.); q.z=mix(.17,.05,up)+.03*sin(T*2.+w*9.); q.x*=mix(.45,1.,up); if(has<.5) q=vec3(0.,.2,0.); nn=vec3(0.,.3,.95); }
 if(aPart>3.5&&!scarf&&!stick){ float b=mix(1.5,0.,stand); float k=-q.y; if(b>.01){ float th=min(k,.40), sh2=max(0.,k-.40); q.y=-sh2-(1.-stand)*0.-mix(th,0.,smoothstep(0.,1.5,b)); q.z+=th*smoothstep(0.,1.5,b); } }
 else if(aPart>.5&&aPart<1.5){ vec3 to=uBall-iPos.xyz; float a=atan(to.x,to.z)-iPos.w; a=clamp(mod(a+9.42477,6.28318)-3.14159,-.9,.9); q.xz=rt(-a)*q.xz; nn.xz=rt(-a)*nn.xz; }
 if(stick&&dark<.5) q=vec3(0.,.2,0.);
 if(aPart<3.5||scarf||stick){ q.yz=rt(lean)*q.yz; q.x+=.02*sin(T*.13)*q.y; }
 q*=iLook.w; q.y+=mix(.02,.40,stand)*1.+hop; q.y+=.42; q.z+=stand*.12;
 float cy=cos(iPos.w),sy=sin(iPos.w); q=vec3(q.x*cy+q.z*sy,q.y,-q.x*sy+q.z*cy)+iPos.xyz; vec3 objectNormal=vec3(nn.x*cy+nn.z*sy,nn.y,-nn.x*sy+nn.z*cy);
 float hd=step(.5,aPart)*step(aPart,1.5); float cap=smoothstep(.655,.665,position.y+.05*smoothstep(.02,-.05,position.z)*1.4); float hand=step(1.5,aPart)*step(aPart,3.5)*step(position.y,-.035);
 if(scarf) vCol=mix(iLook.z<1.5?uHomeCol:uAwayCol,vec3(.85),step(.5,fract(position.x*3.8+.25))); else vCol=aPart>3.5?iCoat*.35+vec3(.015,.02,.03):iCoat; vCol=mix(vCol,iSkin,max(hd,hand)); vCol=mix(vCol,iHair,hd*cap); vCol=mix(vec3(dot(vCol,vec3(.33))),vCol,.72); if(aPart>1.5&&aPart<3.5) vCol*=mix(.84,1.,hand); if(aPart<.5) vCol*=.86+.14*smoothstep(.0,.35,abs(position.x)*2.+position.y*.4); vCol*=(.17+.24*smoothstep(-.2,.5,position.y))*(1.12-.55*smoothstep(21.,38.,length(iPos.xz)));
 vFlu=vec3(0.); vOwn=vec3(0.);
 if(dark>.5){ float bb=mod(atan(iPos.x,-iPos.z)+6.2831853,6.2831853), rw=(length(iPos.xz)-22.22)/.86, shirt=step(aPart,3.5)*(1.-max(hd,hand)); vec3 px=czStand(bb,rw,iLook.x)*uCos.x;
  // Four in ten came in something the light finds: white cotton, or their side's colours. Everybody else is a shape.
  float w=fract(iLook.x*91.7); vec3 ink=iLook.z>1.5?uGlowA:iLook.z>.5?uGlowH:vec3(.55,.66,1.15); vFlu=shirt*ink*step(w,iLook.z>.5?.62:.26)*.42+max(hd,hand)*iSkin*vec3(.06,.03,.10)+hd*(1.-cap)*step(.93,w)*czHue(w*31.)*.9; if(scarf) vFlu=vCol*.9;
  // For as long as a word is up they are only its lamps: whoever is in a letter is white from the lap up, and the rest go dark.
  float card=uStandT.x>.5?smoothstep(.0,.5,uStandT.y-abs(czWrap(bb-uStandT.w))*.65)*clamp(uStandT.z*1.6,0.,1.):0.; vFlu*=1.-.85*card;
  if(stick){ vCol=vec3(.02); vOwn=px*mix(1.75,2.2,card); } else { vec3 to_=normalize(iPos.xyz+vec3(0.,.9,0.)-vec3(0.,10.35,0.)); vOwn=vCol*(czMirror(iPos.xyz+vec3(0.,.9,0.),-to_)*2.6+px*mix(.55,1.5,smoothstep(.2,.7,position.y))*(1.-card))+px*card*shirt*.42; } }
 // The far side of the ring faces them, and the pool of it dims up the bowl.
 { float ib=atan(iPos.x,-iPos.z), ir=length(iPos.xz); vLit=(glow(ib+3.1415927,2.)*.7+glow(ib,2.)*.5)*(.30+.9*exp(-(ir-22.)*.16)); }`)
				.replace("#include <begin_vertex>", `vec3 transformed=q; if(distance(iPos.xyz+vec3(0.,.8,0.),uEye)<3.4) transformed=vec3(0.,-50.,0.);`);
			s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCol; varying vec3 vLit; varying vec3 vFlu; varying vec3 vOwn; uniform vec4 uCos;").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance+=vCol*vLit+vFlu*uCos.x*(.45+.55*max(normal.y,0.))+vOwn;").replace("#include <color_fragment>", "diffuseColor.rgb=vCol;");
		};
		this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false;
	}
	/** Big flags on poles in the two sets of supporters: idle when it is quiet, swept from side to side when it is not. */
	private banners(seats: readonly Seat[]): THREE.Mesh {
		const r = stream("flags"), at: number[] = [], look: number[] = []; let home = 0, away = 0;
		for (let k = 0; k < 4000 && home + away < 34; k++) { const s = seats[(r() * seats.length) | 0]; const f = this.fan[seats.indexOf(s)]; if (!f || Math.hypot(s.x, s.z) < 25.5 || (f === 1 ? home > 21 : away > 11)) continue; if (f === 1) home++; else away++; at.push(s.x, s.y, s.z, s.yaw); look.push(r(), f); }
		const W = 14, H = 6, p: number[] = [], part: number[] = [], ix: number[] = []; for (let i = 0; i <= W; i++) for (let j = 0; j <= H; j++) { p.push((i / W) * 1.7, 1.55 + (j / H) * 1.1, 0); part.push(1); } for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) { const a = i * (H + 1) + j, b = a + H + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); }
		const o = p.length / 3; for (const y of [0, 2.7]) for (let k = 0; k < 4; k++) { p.push(Math.cos(k * 1.5708) * 0.016, y, Math.sin(k * 1.5708) * 0.016); part.push(0); } for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; ix.push(o + k, o + 4 + k, o + n, o + n, o + 4 + k, o + 4 + n); }
		const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1)); g.setIndex(ix); g.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute("iLook", new THREE.InstancedBufferAttribute(new Float32Array(look), 2)); g.instanceCount = look.length / 2;
		const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: this.uniforms, vertexShader: /* glsl */`attribute float aPart; attribute vec4 iPos; attribute vec2 iLook; uniform float uT; uniform float uHome; uniform float uAway; uniform vec3 uHomeCol; uniform vec3 uAwayCol; uniform vec3 uEye; varying vec3 vC; varying vec2 vF; varying float vS; varying float vP;
void main(){ float mood=clamp(iLook.y<1.5?uHome:uAway,0.,1.), live=smoothstep(.15,.7,mood), T=uT*2.6+iLook.x*40.; vec3 q=position; float u=q.x/1.7; float w=sin(u*7.-uT*(6.+iLook.x*2.)+iLook.x*9.); q.z+=aPart*w*.17*u; q.y-=aPart*u*u*mix(.55,.08,live); q.x*=mix(.72,1.,live); vS=1.+aPart*cos(u*7.-uT*(6.+iLook.x*2.)+iLook.x*9.)*.30;
 float a=mix(.35*sin(uT*.4+iLook.x*20.)+.25,sin(T)*.75,live); q.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xy; q.y+=mix(.25,.95,live); q.z+=.25; float c=cos(iPos.w),s=sin(iPos.w); q=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c)+iPos.xyz; if(distance(q,uEye)<6.) q=vec3(0.,-50.,0.);
 vC=iLook.y<1.5?uHomeCol:uAwayCol; vF=vec2(u,(position.y-1.55)/1.1); vP=aPart+step(.5,iLook.x)*2.*aPart; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`, fragmentShader: /* glsl */`varying vec3 vC; varying vec2 vF; varying float vS; varying float vP; uniform float uHouse; void main(){ if(vP<.5){ gl_FragColor=vec4(vec3(.25)*uHouse,1.); return; } vec3 w=vec3(.82); float e=fwidth(vF.y); vec3 c; if(vP>2.){ float d=length((vF-.5)*vec2(1.55,1.)); float f=fwidth(d); c=mix(w,vC,smoothstep(.30-f,.30+f,d)+(1.-smoothstep(.17-f,.17+f,d))); } else c=mix(vC,w,smoothstep(.36-e,.36+e,vF.y)*(1.-smoothstep(.64-e,.64+e,vF.y))); gl_FragColor=vec4(c*vS*.42*(.12+.88*uHouse),1.); }` });
		const o3 = new THREE.Mesh(g, m); o3.frustumCulled = false; return o3;
	}
	colours(home: string, away: string): void {
		this.uniforms.uHomeCol.value.set(home); this.uniforms.uAwayCol.value.set(away);
		const h = new THREE.Color(home), a = new THREE.Color(away), arr = this.coat.array as Float32Array; for (let i = 0; i < this.fan.length; i++) { const f = this.fan[i], c = f === 1 ? h : a; if (f && (i * 7919) % 10 < 4) arr.set([c.r, c.g, c.b], i * 3); else arr.set(this.plain.subarray(i * 3, i * 3 + 3), i * 3); } this.coat.needsUpdate = true;
	}
}
