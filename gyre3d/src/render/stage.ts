/** The renderer: mirror pass, multisampled HDR scene, ambient occlusion, bloom, depth of field, grade. */
import * as THREE from "three";
import { REFLECT_LAYER } from "../athlete/squad";

const QUAD_V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const pass = (fragmentShader: string, uniforms: Record<string, unknown>, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial =>
	new THREE.ShaderMaterial({ vertexShader: QUAD_V, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, ...extra });

const AO = /* glsl */`
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uProjInv; uniform mat4 uProj; uniform vec2 uPx; uniform float uFrame;
vec3 vp(vec2 u){ u=(floor(u/uPx)+.5)*uPx; float d=texture2D(tDepth,u).r; // on a texel centre: half resolution lands on corners, where rounding picks the row
 vec4 p=uProjInv*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }
void main(){ float d=texture2D(tDepth,vUv).r; if(d>=1.){ gl_FragColor=vec4(1.); return; }
 vec2 c0=(floor(vUv/uPx+.25)+.5)*uPx; vec3 p=vp(c0); vec2 e=uPx*2.; vec3 px=vp(c0+vec2(e.x,0.))-p, mx=p-vp(c0-vec2(e.x,0.)), py=vp(c0+vec2(0.,e.y))-p, my=p-vp(c0-vec2(0.,e.y));
 vec3 n=normalize(cross(abs(px.z)<abs(mx.z)?px:mx, abs(py.z)<abs(my.z)?py:my));
 float R=.55, a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831, o=0.; float sr=clamp(R*uProj[1][1]/-p.z*.5,.004,.12); vec2 asp=vec2(uPx.x/uPx.y,1.);
 for(int i=0;i<14;i++){ float f=(float(i)+.5)/14.; float t=a+float(i)*2.39996; vec2 u=vUv+vec2(cos(t),sin(t))*asp*sr*sqrt(f); vec3 v=vp(u)-p; float l=length(v); o+=max(0.,dot(n,v)/(l+1e-4)-.12)*smoothstep(R*1.6,R*.3,l); }
 float ao=clamp(1.-o/14.*2.6,0.,1.); gl_FragColor=vec4(ao,-p.z,0.,1.); }`;
const AO_BLUR = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 uDir; void main(){ vec2 c=texture2D(t,vUv).rg; float s=c.r,w=1.; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q=texture2D(t,vUv+uDir*float(i)).rg; float k=exp(-abs(q.g-c.g)*9.)*exp(-float(i*i)*.12); s+=q.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.,1.); }`;
const DOWN = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; uniform vec2 uKnee; vec3 S(float x,float y){ return min(texture2D(t,vUv+vec2(x,y)*uPx).rgb,vec3(60.)); }
void main(){ vec3 e=S(0.,0.),a=S(-2.,2.),b=S(0.,2.),c=S(2.,2.),d=S(-2.,0.),f=S(2.,0.),g=S(-2.,-2.),h=S(0.,-2.),i=S(2.,-2.),j=S(-1.,1.),k=S(1.,1.),l=S(-1.,-1.),m=S(1.,-1.);
 vec3 r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125; if(uFirst>.5){ float q=max(r.r,max(r.g,r.b)); r*=smoothstep(uKnee.x,uKnee.y,q); } gl_FragColor=vec4(r,1.); }`;
const UP = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; void main(){ vec3 s=texture2D(t,vUv).rgb*4.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ if(x==0&&y==0) continue; s+=texture2D(t,vUv+vec2(x,y)*uPx).rgb*(x==0||y==0?2.:1.); } gl_FragColor=vec4(s/16.,1.); }`;
/** Half-size picture with the signed circle of confusion beside it: negative in front of the focus, and in units of the widest blur. */
const LENS = `float dz(vec2 u){ float d=texture2D(tDepth,u).r; vec4 p=uProjInv*vec4(0.,0.,d*2.-1.,1.); return -p.z/p.w; }
float coc(float z){ float c=clamp((1./uFocus-1./max(z,.1))*uAperture,-1.,1.); return c<0.?c*.85:c; }`;
const PRE = /* glsl */`
varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tDepth; uniform mat4 uProjInv; uniform vec2 uPx; uniform float uFocus; uniform float uAperture; ${LENS}
void main(){ vec3 s=vec3(0.); float w=0.,m=1e3,c=0.; for(int i=0;i<4;i++){ vec2 u=vUv+(vec2(float(i&1),float(i>>1))-.5)*uPx; float z=dz(u),k=coc(z); vec3 v=min(texture2D(tScene,u).rgb,vec3(14.)); float q=(abs(k)+.02)/(1.+.15*max(v.r,max(v.g,v.b))); s+=v*q; w+=q; if(z<m){ m=z; c=k; } } gl_FragColor=vec4(s/w,c); }`;
/** A disc gathered on a golden spiral. What is behind cannot spill over what is in front; what is in front spills over everything. */
const BOKEH = /* glsl */`
varying vec2 vUv; uniform sampler2D t; uniform vec2 uPx; uniform float uR;
void main(){ vec4 c=texture2D(t,vUv); vec3 far=c.rgb,near=vec3(0.); float fw=1.,nw=0.,cc=max(c.a,0.)*uR; float a=6.2831*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 const float N=40.; for(float i=1.;i<=N;i++){ float r=sqrt(i/N)*uR; a+=2.39996323; vec4 s=texture2D(t,vUv+vec2(cos(a),sin(a))*r*uPx); float k=s.a*uR; float f=smoothstep(r-1.2,r+1.2,min(max(k,0.),max(cc,.0)*1.6+.5)); far+=s.rgb*f; fw+=f; float n=smoothstep(r-1.2,r+1.2,-k); near+=s.rgb*n; nw+=n; }
 float cover=clamp(nw/N*2.6,0.,1.); vec3 col=mix(far/fw,near/max(nw,1e-3),cover); gl_FragColor=vec4(col,max(cover,clamp((abs(c.a)*uR-.4)/1.1,0.,1.))); }`;
const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D tScene; uniform sampler2D tAO; uniform sampler2D tBloom; uniform sampler2D tBokeh; uniform sampler2D tDepth; uniform mat4 uProjInv; uniform vec2 uPx; uniform float uFocus; uniform float uAperture; uniform float uTime; uniform float uExposure; uniform float uSat; uniform float uAoOn; uniform float uFade; uniform float uR; uniform float uBloom; uniform vec4 uHaze;
${LENS}
vec3 agx(vec3 c){ // AgX by Troy Sobotka, polynomial fit by Benjamin Wrensch
 const mat3 I=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
 const mat3 O=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
 c=I*max(c,1e-6); c=clamp((log2(c)+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
 float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.22)); c=l+uSat*(c-l); return clamp(O*c,0.,1.); }
void main(){
 vec3 c=texture2D(tScene,vUv).rgb; float away=uHaze.a>0.?exp(-dz(vUv)*uHaze.a):1.; float ao=texture2D(tAO,vUv).r;
 if(uAperture>0.){ vec4 b=vec4(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) b+=texture2D(tBokeh,vUv+vec2(x,y)*uPx*2.)*(x==0?2.:1.)*(y==0?2.:1.); b/=16.; /* the gather turns its spiral every pixel; this is where that averages out */ float own=0.; for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0.):vec2(i<3?(i==1?1.:-1.):0.,i<3?0.:(i==3?1.:-1.)); own+=clamp((abs(coc(dz(vUv+o*uPx)))*uR*2.-.7)/1.6,0.,1.)*(i==0?.36:.16); } float k=max(own,b.a*step(.001,b.a)*smoothstep(0.,.6,b.a)); // sharp stays full size; the rest comes from the lens
  c=mix(c,b.rgb,k); ao=mix(ao,1.,k*.5); }
 c*=mix(1.,mix(ao,1.,.12),uAoOn); c=c*away+uHaze.rgb*(1.-away); c+=texture2D(tBloom,vUv).rgb*uBloom;
 if(uAperture<=0.){ vec3 b=texture2D(tScene,vUv+vec2(uPx.x,0.)).rgb+texture2D(tScene,vUv-vec2(uPx.x,0.)).rgb+texture2D(tScene,vUv+vec2(0.,uPx.y)).rgb+texture2D(tScene,vUv-vec2(0.,uPx.y)).rgb; c+=clamp(c-b*.25,-.12,.12)*.55; c=max(c,0.); } // the edge a camera control unit puts on everything
 vec2 q=vUv-.5; c*=1.-dot(q,q)*.30; c*=uExposure;
 c=agx(c); c=mix(c,c*c*(3.-2.*c),.42);
 float g=fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.7,vec2(12.9898,78.233)))*43758.5453); c+=(g-.5)*.010; c*=uFade;
 gl_FragColor=vec4(c,1.); }`;

export interface Quality { scale: number; samples: number; ao: boolean; mirror: number; shadow: number }
export const QUALITY: Record<"low" | "medium" | "high", Quality> = {
	low: { scale: 0.75, samples: 0, ao: false, mirror: 0.25, shadow: 1024 }, medium: { scale: 1, samples: 4, ao: true, mirror: 0.4, shadow: 2048 }, high: { scale: 1.1, samples: 4, ao: true, mirror: 0.5, shadow: 2048 },
};

export class Stage {
	readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(30, 1, 0.12, 160);
	readonly mirrorMatrix = new THREE.Matrix4(); mirror!: THREE.WebGLRenderTarget;
	/** Focus distance and lens opening; zero opening is a deep-focus broadcast lens. */
	focus = 20; aperture = 0; exposure = 1.22; fade = 1; saturation = 1.18;
	private main!: THREE.WebGLRenderTarget; private ao!: THREE.WebGLRenderTarget; private ao2!: THREE.WebGLRenderTarget; private readonly mips: THREE.WebGLRenderTarget[] = [];
	private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private readonly qs = new THREE.Scene(); private readonly qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	private readonly mAO = pass(AO, { tDepth: null, uProjInv: new THREE.Matrix4(), uProj: new THREE.Matrix4(), uPx: new THREE.Vector2(), uFrame: 0 });
	private readonly mBlur = pass(AO_BLUR, { t: null, uDir: new THREE.Vector2() }); private readonly mDown = pass(DOWN, { t: null, uPx: new THREE.Vector2(), uFirst: 0, uKnee: new THREE.Vector2(1.1, 2.6) });
	private readonly mUp = pass(UP, { t: null, uPx: new THREE.Vector2() }, { blending: THREE.AdditiveBlending, transparent: true });
	private readonly mFinal = pass(FINAL, { tScene: null, tAO: null, tBloom: null, tBokeh: null, uR: 1, tDepth: null, uProjInv: new THREE.Matrix4(), uPx: new THREE.Vector2(), uFocus: 20, uAperture: 0, uTime: 0, uExposure: 1, uSat: 1.18, uAoOn: 1, uFade: 1, uBloom: 0.16, uHaze: new THREE.Vector4() });
	private readonly mPre = pass(PRE, { tScene: null, tDepth: null, uProjInv: new THREE.Matrix4(), uPx: new THREE.Vector2(), uFocus: 20, uAperture: 0 }); private readonly mBokeh = pass(BOKEH, { t: null, uPx: new THREE.Vector2(), uR: 10 }); private pre!: THREE.WebGLRenderTarget; private bokeh!: THREE.WebGLRenderTarget;
	private readonly mirrorCam = new THREE.PerspectiveCamera(); private w = 0; private h = 0; private readonly white: THREE.DataTexture;
	constructor(readonly canvas: HTMLCanvasElement, public quality: Quality) {
		this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false, depth: false });
		this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.info.autoReset = false;
		this.quad.frustumCulled = false; this.qs.add(this.quad); this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
		this.mirrorCam.layers.set(REFLECT_LAYER); this.resize(true);
	}
	/** A room full of small bright things in smoke wants a different exposure from a lit one: a lower bar for what blooms, more of it, and air that can be seen. */
	cosmic(k: number): void { this.mDown.uniforms.uKnee.value.set(1.1 - 0.45 * k, 2.6 - 0.7 * k); this.mFinal.uniforms.uBloom.value = 0.16 + 0.045 * k; this.mFinal.uniforms.uHaze.value.set(0.018 * k, 0.004 * k, 0.050 * k, 0.0060 * k); this.saturation = 1.18 + 0.20 * k; }
	setQuality(q: Quality): void { this.quality = q; this.resize(true); }
	resize(force = false): void {
		const el = this.canvas.parentElement ?? this.canvas, cw = Math.max(2, el.clientWidth), ch = Math.max(2, el.clientHeight), pr = Math.min(devicePixelRatio || 1, 2) * Math.min(1, this.quality.scale / Math.min(devicePixelRatio || 1, 1.5));
		const w = Math.round(cw * pr), h = Math.round(ch * pr); if (!force && w === this.w && h === this.h) return; this.w = w; this.h = h;
		this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
		for (const t of [this.main, this.ao, this.ao2, this.mirror, this.pre, this.bokeh, ...this.mips]) t?.dispose(); this.mips.length = 0;
		const half = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
		this.main = new THREE.WebGLRenderTarget(w, h, { ...half, samples: this.quality.samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
		this.ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { ...half, depthBuffer: false }); this.ao2 = this.ao.clone(); this.pre = this.ao.clone(); this.bokeh = this.ao.clone();
		const m = this.quality.mirror; const old = this.mirror; this.mirror = new THREE.WebGLRenderTarget(Math.max(2, (w * m) | 0), Math.max(2, (h * m) | 0), { ...half, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }); if (old) this.onMirror?.();
		for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && Math.min(a, b) > 8; i++, a >>= 1, b >>= 1) this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...half, depthBuffer: false }));
	}
	onMirror: (() => void) | null = null;
	private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.qs, this.qc); }
	private reflect(): void {
		const c = this.camera, r = this.mirrorCam; c.updateMatrixWorld(); const pos = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), rot = new THREE.Matrix4().extractRotation(c.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot), up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot);
		r.position.set(pos.x, -pos.y, pos.z); r.up.set(up.x, -up.y, up.z) ; const t = new THREE.Vector3(pos.x + look.x, -(pos.y + look.y), pos.z + look.z);
		r.lookAt(t); r.projectionMatrix.copy(c.projectionMatrix); r.projectionMatrixInverse.copy(c.projectionMatrixInverse); r.updateMatrixWorld();
		this.mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse);
		const auto = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false; this.renderer.setRenderTarget(this.mirror); this.renderer.clear(); this.renderer.render(this.scene, r); this.renderer.shadowMap.autoUpdate = auto;
	}
	render(time: number): void {
		const R = this.renderer, c = this.camera; R.info.reset(); this.resize(); this.reflect();
		R.setRenderTarget(this.main); R.clear(); R.render(this.scene, c);
		const depth = this.main.depthTexture;
		if (this.quality.ao) {
			const u = this.mAO.uniforms; u.tDepth.value = depth; u.uProjInv.value.copy(c.projectionMatrixInverse); u.uProj.value.copy(c.projectionMatrix); u.uPx.value.set(1 / this.w, 1 / this.h); this.draw(this.mAO, this.ao);
			this.mBlur.uniforms.t.value = this.ao.texture; this.mBlur.uniforms.uDir.value.set(2 / this.w, 0); this.draw(this.mBlur, this.ao2); this.mBlur.uniforms.t.value = this.ao2.texture; this.mBlur.uniforms.uDir.value.set(0, 2 / this.h); this.draw(this.mBlur, this.ao);
		}
		let src: THREE.Texture = this.main.texture, sw = this.w, sh = this.h;
		this.mips.forEach((m, i) => { const u = this.mDown.uniforms; u.t.value = src; u.uPx.value.set(1 / sw, 1 / sh); u.uFirst.value = i ? 0 : 1; this.draw(this.mDown, m); src = m.texture; sw = m.width; sh = m.height; });
		const auto = R.autoClear; R.autoClear = false; for (let i = this.mips.length - 1; i > 0; i--) { const a = this.mips[i]; this.mUp.uniforms.t.value = a.texture; this.mUp.uniforms.uPx.value.set(1 / a.width, 1 / a.height); this.draw(this.mUp, this.mips[i - 1]); } R.autoClear = auto;
		const rad = this.w * 0.0085; // widest blur, in half-size pixels
		if (this.aperture > 0) { const p = this.mPre.uniforms; p.tScene.value = this.main.texture; p.tDepth.value = depth; p.uProjInv.value.copy(c.projectionMatrixInverse); p.uPx.value.set(1 / this.w, 1 / this.h); p.uFocus.value = this.focus; p.uAperture.value = this.aperture; this.draw(this.mPre, this.pre); const q = this.mBokeh.uniforms; q.t.value = this.pre.texture; q.uPx.value.set(2 / this.w, 2 / this.h); q.uR.value = rad; this.draw(this.mBokeh, this.bokeh); }
		const f = this.mFinal.uniforms; f.tBokeh.value = this.bokeh.texture; f.uR.value = rad; f.tScene.value = this.main.texture; f.tAO.value = this.quality.ao ? this.ao.texture : this.white; f.tBloom.value = this.mips[0].texture; f.tDepth.value = depth; f.uProjInv.value.copy(c.projectionMatrixInverse); f.uPx.value.set(1 / this.w, 1 / this.h); f.uFocus.value = this.focus; f.uAperture.value = this.aperture; f.uTime.value = time % 1000; f.uExposure.value = this.exposure; f.uSat.value = this.saturation; f.uAoOn.value = this.quality.ao ? 1 : 0; f.uFade.value = this.fade;
		this.draw(this.mFinal, null);
	}
}
