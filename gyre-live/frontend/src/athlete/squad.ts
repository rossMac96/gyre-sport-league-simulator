/**
 * Every athlete on the floor in a handful of draw calls.
 *
 * Bones and looks live in one float texture, a row per athlete; the meshes are instanced
 * over the rows. The camera gets the full body near and the light one far; the shadow
 * lamps and the floor's reflection only ever see the light one.
 */
import * as THREE from "three";
import type { AthleteAsset, RawMesh } from "./asset";
import { BONES } from "./rig";
import { rgb, luma, type Look } from "./look";

export const MAX_ROWS = 40;
const WIDTH = BONES * 3 + 12;
export const REFLECT_LAYER = 2;

const VERT_HEAD = /* glsl */`
attribute vec3 aDelta; attribute vec3 aRef; attribute vec3 aNormalF; attribute vec4 aSi; attribute vec4 aSw; attribute float aRegion; attribute float aRow;
uniform sampler2D uRows;
#ifndef DEPTH_ONLY
varying vec3 vRef; varying float vRegion; flat varying int vRow; varying float vHem;
#endif
mat4 boneAt(int row, float b){ int x=int(b+.5)*3; vec4 a=texelFetch(uRows,ivec2(x,row),0),c=texelFetch(uRows,ivec2(x+1,row),0),d=texelFetch(uRows,ivec2(x+2,row),0);
 return mat4(a.x,c.x,d.x,0., a.y,c.y,d.y,0., a.z,c.z,d.z,0., a.w,c.w,d.w,1.); }
mat4 skinMat(int row){ return boneAt(row,aSi.x)*aSw.x+boneAt(row,aSi.y)*aSw.y+boneAt(row,aSi.z)*aSw.z+boneAt(row,aSi.w)*aSw.w; }
`;
const FRAG_HEAD = /* glsl */`
varying vec3 vRef; varying float vRegion; flat varying int vRow; varying float vHem;
uniform sampler2D uRows; uniform sampler2D uDigits; uniform sampler2D uNames; uniform vec3 uEyeL; uniform vec3 uEyeR;
vec4 P(int k){ return texelFetch(uRows, ivec2(${BONES * 3}+k, vRow), 0); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 gDx, gDy; // of the number's own plane: taken once outside every branch, or the edges sparkle
float digit(float d, vec2 u){ vec2 q=clamp(u,0.,1.); float in1=step(0.,u.x)*step(u.x,1.)*step(0.,u.y)*step(u.y,1.); return in1*textureGrad(uDigits, vec2((d+.04+q.x*.92)/10., q.y), gDx*vec2(.092,.5), gDy*vec2(.092,.5)).r; }
float ridge(float n){ n=2.*n-1.; return exp(-n*n*9.); }
/** How the shirt hangs: long folds gathering toward the hem, creases running out of the armpit, and a slouch at the waist. */
float drape(vec3 r, float ph, float s){
 vec3 w=r+.035*vec3(n3(r*7.+s),n3(r*6.+s+9.),n3(r*7.+s+17.)); float a=atan(r.x,r.z+.02);
 float hang=ridge(n3(vec3(a*3.1+s,w.y*2.6-ph*.35,ph*.5+s)))*smoothstep(1.36,.95,r.y);
 vec2 p=vec2(abs(w.x)-.185,w.y-1.325); float d=length(p); float pit=ridge(n3(vec3(atan(p.y,p.x)*3.2,d*5.-ph*.3,s+sign(r.x)*3.+ph*.4)))*exp(-d*8.)*smoothstep(.025,.10,d);
 float slouch=ridge(n3(vec3(w.x*5.+w.y*9.,w.y*17.,s+ph*.6)))*exp(-pow((r.y-1.02)*8.,2.))*.7;
 return hang*.9+pit*.8+slouch; }
float number(float n, vec2 u){ // u centred, y up, one digit is 1 x 2
 if(n<10.) return digit(n, vec2(u.x+.5, u.y*.5+.5));
 return max(digit(floor(n/10.), vec2(u.x+1., u.y*.5+.5)), digit(mod(n,10.), vec2(u.x, u.y*.5+.5))); }
float gBump=0.;
// What each part of an athlete gives back under ultraviolet (../cosmic), and what shines by itself. Unused, and free, in daylight.
vec3 gFlu=vec3(0.), gOwn=vec3(0.);
float hairline(vec3 r){ float y=-r.z; float h=y<-.13?mix(1.640,1.632,clamp((y+.165)/.035,0.,1.)):y<-.105?mix(1.632,1.612,(y+.13)/.025):y<-.09?mix(1.612,1.598,(y+.105)/.015):y<-.04?1.600:y<-.022?mix(1.600,1.550,(y+.04)/.018):y<.01?mix(1.550,1.505,(y+.022)/.032):1.498;
 return r.y-h-.0045+.007*(n3(vec3(r.x*260.,r.y*90.,r.z*260.))-.5)+.004*(n3(r*45.)-.5); }
void dress(inout vec3 col, inout float rough){
 int R=int(vRegion+.5); vec3 r=vRef; float front=step(0.,r.z+.0); vec3 rdx=dFdx(r),rdy=dFdy(r);
 if(R==1){
  // Cut the cloth: collar, cuffs and hem are curves here, not whichever edge loops the body happened to have.
  float by=-r.z, neck=by<-.04?mix(1.392,1.42,clamp((by+.10)/.06,0.,1.)):by<.02?mix(1.42,1.445,(by+.04)/.06):mix(1.445,1.452,clamp((by-.02)/.06,0.,1.)); float cuff=(dot(vec3(abs(r.x),by,r.y)-vec3(.186,.012,1.368),vec3(.104,-.008,-.273)))/.08541; float arm=step(.205,abs(r.x))*step(r.y,1.37);
  float cut=min(min(mix(1.,neck-r.y,step(abs(r.x),.14)),r.y-.862),mix(1.,(.76-cuff)*.29,arm)); if(cut<0.) discard;
  vec4 A=P(1),Bc=P(2); vec3 a=A.rgb,b=Bc.rgb; int pat=int(A.a+.5); float sleeve=step(.195,abs(r.x)); float m=0.;
  if(pat==1) m=step(.5,fract((r.y+.03)*8.));
  else if(pat==2) m=step(0.,r.x);
  else if(pat==3) m=smoothstep(.052,.050,abs(r.x*.72+(r.y-1.16)*.7));
  else if(pat==4){ float c=abs(r.x)*.9+1.27-r.y; m=smoothstep(.0,.002,c)*smoothstep(.055,.053,c)+smoothstep(.085,.087,c)*smoothstep(.115,.113,c); m*=1.-sleeve; }
  else if(pat==5) m=step(1.255,r.y);
  else if(pat==6) m=step(.62,fract(r.x*16.+.31));
  if(sleeve>.5&&pat!=5&&pat!=1&&pat!=2) m=0.;
  if(front<.5&&sleeve<.5&&pat!=2&&pat!=5) m*=pat==4?0.:step(r.y,1.235);
  m=max(m,1.-smoothstep(.0125,.0135,cut));
  col=mix(a,b,clamp(m,0.,1.)); vec3 ga=P(10).rgb,gb=P(11).rgb; gFlu=mix(ga*.92,gb*1.05,clamp(m,0.,1.)); float pipe=1.-smoothstep(.0125,.0135,cut); gOwn=gb*pipe*.32;
  // number, with a keyline so it survives any pattern
  vec2 u; float sc;
  if(front>.5){ sc=.052; u=vec2(r.x+.0,r.y-1.245)/sc; gDx=rdx.xy/sc; gDy=rdy.xy/sc; } else { sc=.108; u=vec2(-r.x,r.y-1.115)/sc; gDx=rdx.xy*vec2(-1.,1.)/sc; gDy=rdy.xy*vec2(-1.,1.)/sc; }
  float inkL=P(8).a; vec3 ink=inkL>.5?vec3(.93):vec3(.03); vec3 key=inkL>.5?vec3(.03):vec3(.93);
  if(sleeve<.5){ float e=.09; float k=number(Bc.a,u); float o=max(max(number(Bc.a,u+vec2(e,0)),number(Bc.a,u-vec2(e,0))),max(number(Bc.a,u+vec2(0,e*1.6)),number(Bc.a,u-vec2(0,e*1.6))));
   if(pat!=0) col=mix(col,key,smoothstep(.4,.6,o)); col=mix(col,ink,smoothstep(.4,.6,k)); gFlu=mix(gFlu,vec3(0.),smoothstep(.4,.6,o)); gFlu=mix(gFlu,vec3(1.05,1.15,1.7)*1.15,smoothstep(.4,.6,k)); gOwn+=vec3(.16,.17,.26)*smoothstep(.4,.6,k);
   if(front<.5){ vec2 q=vec2(-r.x/.30+.5,(r.y-1.262)/.044+.5); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float nm=textureGrad(uNames,vec2(q.x,(P(6).a+q.y)/${MAX_ROWS}.),vec2(-rdx.x/.30,rdx.y/.044/${MAX_ROWS}.),vec2(-rdy.x/.30,rdy.y/.044/${MAX_ROWS}.)).r; col=mix(col,ink,nm); gFlu=mix(gFlu,vec3(.02),nm); } }
  }
  float weave=n3(r*vec3(900.,900.,900.)); col*=.94+.1*weave; rough=.82;
  float fd=drape(r,P(9).x,float(vRow)*3.7); gBump=.0105*fd+.00006*weave; col*=.80+.24*smoothstep(.02,.75,fd); gFlu*=.62+.46*smoothstep(.02,.75,fd);
  if(!gl_FrontFacing){ col*=.35; gFlu*=.4; gOwn*=.3; }
 } else if(R==2){
  if(r.y<.572) discard; col=P(3).rgb; float side=smoothstep(.018,.016,abs(r.z+.0)); col=mix(col,P(2).rgb,side*step(.12,abs(r.x))); col=mix(col,P(2).rgb,smoothstep(.584,.583,r.y));
  float sf=ridge(n3(vec3(atan(abs(r.x)-.09,r.z)*2.6+float(vRow),r.y*6.-P(9).x*.4,P(9).x*.5+sign(r.x)*4.)))*smoothstep(1.02,.72,r.y)+.8*ridge(n3(vec3(abs(r.x)*26.-r.y*12.,r.y*9.,float(vRow)+P(9).x*.4)))*exp(-pow((r.y-.90)*11.,2.));
  rough=.78; gBump=.0095*sf; col*=.80+.24*smoothstep(.02,.7,sf); { float st=side*step(.12,abs(r.x)), hem=smoothstep(.590,.586,r.y); gFlu=vec3(.05,.02,.16)*(.7+.5*sf)+P(11).rgb*max(st,hem)*1.1; gOwn=P(11).rgb*max(st,hem)*.18; } if(!gl_FrontFacing){ col*=.3; gFlu*=.3; gOwn*=.2; }
 } else if(R==3){
  vec3 k=P(6).rgb; col=k; float dark=step(luma3(k),.35); vec3 acc=dark>.5?vec3(.85):vec3(.05);
  float ax=abs(r.x)-.172-.38*(r.z+.05), u=r.z; // across and along the shoe
  float sole=smoothstep(.0105,.0095,r.y); float knit=n3(r*vec3(700.,500.,700.)); col*=.82+.3*knit;
  float wv=r.y-.030-.012*sin((u-.01)*38.); float stripe=smoothstep(.0062,.0054,abs(wv)*(1.+max(0.,u)*6.))*step(-.075,u)*step(u,.105); col=mix(col,acc,stripe);
  float lace=step(abs(ax),.020)*step(.012,u)*step(u,.098)*step(.040,r.y); col=mix(col,k*.45,lace); col=mix(col,vec3(.8),lace*step(.55,fract(u*88.)));
  float cap=smoothstep(.138,.141,u)*step(.0,r.y); col=mix(col,k*.7,cap); col=mix(col,mix(vec3(.80),vec3(.10),step(r.y,-.008)),sole); col=mix(col,acc*.8,sole*smoothstep(.0012,.0006,abs(r.y-.001))); rough=mix(.6,.75,sole); gBump=.0003*knit; { float w=fract(P(10).a*.6180)*3.; vec3 hot=w<1.?vec3(1.45,.06,.85):w<2.?vec3(.55,1.45,.04):vec3(.04,1.05,1.4); gFlu=hot*(stripe*1.1+sole*.75+.10*knit)+vec3(1.,1.1,1.6)*lace; gOwn=hot*sole*.35; }
 } else if(R==4){
  vec3 c=r.x>0.?uEyeL:uEyeR; vec3 d=normalize(r-c); float a=length(d.xy); vec3 iris=P(7).rgb*(.6+.8*smoothstep(.2,.5,a)); col=mix(vec3(.50,.47,.45), iris, step(0.,d.z)*smoothstep(.60,.55,a)); col=mix(col,vec3(.004),step(0.,d.z)*smoothstep(.27,.24,a)); col*=.40+.55*smoothstep(.55,-.1,d.y); rough=.1; gFlu=vec3(.55,.62,.95)*smoothstep(.55,.60,a)*.55;
 } else if(R==5){
  if(r.y<1.72&&r.y>1.46&&length(r.xz-vec2(0.,.05))<.135&&hairline(r)<0.) discard; col=P(5).rgb; float s=n3(vec3(r.x*220.,r.y*40.,r.z*220.)); col*=.55+.9*s; rough=.55; gBump=.0016*s; { float dye=fract(P(11).a*.6180); if(dye<.34){ float lock=smoothstep(.52,.66,n3(vec3(r.x*34.,r.y*5.+dye*60.,r.z*34.))); gFlu=mix(P(11).rgb,P(10).rgb,step(.17,dye))*lock*(.35+.8*s); } }
 } else {
  vec4 S=P(0); vec3 skin=S.rgb; col=skin; float tone=luma3(skin); rough=mix(.58,.30,P(4).a);
  float blotch=n3(r*38.); col*=.95+.09*blotch; col=mix(col,col*vec3(1.08,.88,.84),.35*n3(r*9.+4.));
  gBump=.00004*n3(r*700.)+.00025*n3(r*60.);
  if(r.y>1.49){ float hd=smoothstep(-.004,.004,hairline(r))*step(abs(r.x),.081); col=mix(col,P(5).rgb*.8,hd*.92); }
  if(r.y>1.44){ // face
   float f=smoothstep(.05,.09,r.z); float ax=abs(r.x);
   float hue=P(11).a, war=mod(floor(hue),3.); // face paint: two bars under each eye, a single bar across, or dots along the cheekbone
   { float cy=1.5525-ax*.10, bar=smoothstep(.0036,.0026,abs(r.y-cy))+smoothstep(.0036,.0026,abs(r.y-cy+.0115)); bar*=smoothstep(.018,.021,ax)*smoothstep(.058,.054,ax); float across=smoothstep(.0050,.0038,abs(r.y-1.5535-.004*cos(ax*70.)))*smoothstep(.064,.060,ax); float dots=smoothstep(.0034,.0024,length(vec2(mod(ax+.004,.0105)-.00525,r.y-1.5555+ax*.12)))*smoothstep(.020,.022,ax)*smoothstep(.062,.060,ax); float p=(war<.5?bar:war<1.5?across:dots)*f; gFlu=mix(P(10).rgb,vec3(1.,1.1,1.6),war>1.5?1.:0.)*p*1.25; gOwn=gFlu*.12; }
   float lip=smoothstep(.028,.018,ax)*smoothstep(.0105,.006,abs(r.y-1.5015+ .10*ax*ax*12.))*f; col=mix(col,skin*vec3(.86,.50,.48),lip*.75); rough=mix(rough,.35,lip);
   float by=1.5895+.012*sin(clamp((ax-.012)/.042,0.,1.)*2.6)-.004; float brow=smoothstep(.0052,.0028,abs(r.y-by))*smoothstep(.012,.018,ax)*smoothstep(.056,.046,ax)*f; col=mix(col,P(5).rgb*.7,brow*.85*(.6+.6*n3(r*vec3(500.,150.,300.))));
   float cheek=exp(-(pow(ax-.045,2.)+pow(r.y-1.532,2.))*2200.)*f; col=mix(col,col*vec3(1.12,.82,.78),cheek*(.35+.5*P(4).a));
   float sock=exp(-(pow(ax-.033,2.)*1.2+pow(r.y-1.5725,2.)*3.)*3600.)*f; col*=1.-.32*sock;
   float jaw=smoothstep(1.535,1.50,r.y)*smoothstep(1.44,1.462,r.y)*smoothstep(-.02,.03,r.z)+smoothstep(.014,.008,abs(r.y-1.515))*smoothstep(.034,.026,ax)*f; col=mix(col,P(5).rgb,clamp(jaw,0.,1.)*P(5).a*(.35+.4*n3(r*700.))*(1.-lip));
  }
  vec4 K=P(4); float sockY=smoothstep(.262,.259,r.y); if(sockY>0.&&abs(r.x)<.33){ vec3 so=K.rgb; so=mix(so,P(2).rgb,step(.232,r.y)*step(r.y,.25)); col=mix(col,so,sockY); rough=mix(rough,.9,sockY); gBump+=sockY*.0008*sin(r.x*900.); gFlu=mix(gFlu,mix(P(10).rgb*.85,P(11).rgb*1.1,step(.232,r.y)*step(r.y,.25)),sockY); }
  // Tape round the arm above the elbow.
  { float up=abs(r.x)-.262; if(up>-.02&&up<.03&&r.y<1.25&&r.y>1.10){ float e=smoothstep(.0075,.006,abs(r.y-1.178+abs(up)*.4)); gFlu=max(gFlu,P(11).rgb*e*.9); } }
  // The Warden's bands: a full sleeve on both forearms, so the Wings can read the Ring at a glance.
  if(P(3).a>.5&&abs(r.x)>.29&&r.y<1.085&&r.y>.90){ col=P(8).rgb; float e=min(1.085-r.y,r.y-.90); col=mix(P(2).rgb,col,step(.012,e)); rough=.75; gBump=.0006*sin(r.y*1400.); gFlu=vec3(.8,1.5,.04)*1.1; gOwn=vec3(.8,1.5,.04)*(.55+.45*step(.012,e)); }
 }
}
`;
const LUMA = `float luma3(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }\n`;

const geometryOf = (m: RawMesh): THREE.InstancedBufferGeometry => {
	const g = new THREE.InstancedBufferGeometry();
	g.setAttribute("position", new THREE.BufferAttribute(m.pos, 3)); g.setAttribute("aDelta", new THREE.BufferAttribute(m.delta, 3)); g.setAttribute("aRef", new THREE.BufferAttribute(m.ref, 3));
	g.setAttribute("normal", new THREE.BufferAttribute(m.nm, 4, true)); g.setAttribute("aNormalF", new THREE.BufferAttribute(m.nf, 4, true));
	g.setAttribute("aSi", new THREE.BufferAttribute(m.si, 4)); g.setAttribute("aSw", new THREE.BufferAttribute(m.sw, 4, true)); g.setAttribute("aRegion", new THREE.BufferAttribute(m.region, 1));
	g.setIndex(new THREE.BufferAttribute(m.index, 1));
	const rows = new THREE.InstancedBufferAttribute(new Float32Array(MAX_ROWS), 1); rows.setUsage(THREE.DynamicDrawUsage); g.setAttribute("aRow", rows);
	g.instanceCount = 0; return g;
};

const blankTexture = (): THREE.DataTexture => {
	const texture = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
	texture.needsUpdate = true;
	return texture;
};

const digitsTexture = (): THREE.Texture => {
	// Node-based rig tests do not have a DOM. The shader is not compiled there,
	// but the texture objects still need to be valid Three.js resources.
	if (typeof document === "undefined") return blankTexture();
	const c = document.createElement("canvas"); c.width = 2560; c.height = 512; const x = c.getContext("2d")!;
	x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic";
	x.font = "800 600px 'Archivo Variable'"; (x as any).fontStretch = "condensed";
	for (let d = 0; d < 10; d++) { x.save(); x.translate(256 * d + 128, 464); const w = x.measureText(String(d)).width; x.scale(Math.min(1, 224 / w), 1); x.fillText(String(d), 0, 0); x.restore(); }
	const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
};

export class Squad {
	readonly group = new THREE.Group();
	readonly rows = new Float32Array(WIDTH * MAX_ROWS * 4);
	private readonly tex: THREE.DataTexture;
	private readonly digits: THREE.Texture;
	private readonly depth: THREE.MeshDepthMaterial;
	private readonly names: { canvas: HTMLCanvasElement | null; tex: THREE.Texture };
	private readonly lods: { near: THREE.InstancedBufferGeometry; far: THREE.InstancedBufferGeometry; cast: THREE.InstancedBufferGeometry; mirror: THREE.InstancedBufferGeometry; hair: number }[] = [];
	private readonly hair: number[] = new Array(MAX_ROWS).fill(0);
	readonly material: THREE.MeshStandardMaterial;
	constructor(asset: AthleteAsset) {
		this.tex = new THREE.DataTexture(this.rows, WIDTH, MAX_ROWS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
		const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
		if (canvas !== null) { canvas.width = 512; canvas.height = MAX_ROWS * 64; }
		this.names = { canvas, tex: canvas === null ? blankTexture() : new THREE.CanvasTexture(canvas) }; this.names.tex.anisotropy = 8;
		this.digits = digitsTexture();
		const uniforms = { uRows: { value: this.tex }, uDigits: { value: this.digits }, uNames: { value: this.names.tex }, uEyeL: { value: asset.eyes[0]! }, uEyeR: { value: asset.eyes[1]! } };
		const mat = this.material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 0, envMapIntensity: 0.9 });
		mat.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, uniforms);
			s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${VERT_HEAD}`)
				.replace("#include <beginnormal_vertex>", /* glsl */`int row=int(aRow+.5); float mixF=texelFetch(uRows,ivec2(${BONES * 3},row),0).a; mat4 sk=skinMat(row); vec3 objectNormal=normalize(mat3(sk)*mix(normal.xyz,aNormalF.xyz,mixF));`)
				.replace("#include <begin_vertex>", /* glsl */`vec3 transformed=(sk*vec4(position+aDelta*mixF,1.)).xyz; vRef=aRef; vRegion=aRegion; vRow=row; vHem=0.;`);
			s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${LUMA}${FRAG_HEAD}`)
				.replace("#include <color_fragment>", `vec3 dCol=vec3(1.); float dRough=.6; dress(dCol,dRough); diffuseColor.rgb=dCol;`)
				.replace("#include <roughnessmap_fragment>", `float roughnessFactor=dRough;`)
				.replace("#include <normal_fragment_maps>", /* glsl */`{ vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1); float bx=dFdx(gBump),by=dFdy(gBump);
 vec3 g=sign(det)*(bx*r1+by*r2); vec3 nn=abs(det)*normal-g; float far=smoothstep(26.,8.,length(vViewPosition)); normal=normalize(mix(normal,normalize(nn),far)); }`)
				.replace("#include <opaque_fragment>", /* glsl */`if(vRegion<.5){ float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.); outgoingLight+=dCol*vec3(.55,.16,.09)*rim*.22; }\n#include <opaque_fragment>`);
		};
		this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
		const depth = this.depth;
		depth.onBeforeCompile = (s) => {
			s.uniforms.uRows = uniforms.uRows;
			s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n#define DEPTH_ONLY\n${VERT_HEAD}`)
				.replace("#include <begin_vertex>", `int row=int(aRow+.5); float mixF=texelFetch(uRows,ivec2(${BONES * 3},row),0).a; vec3 transformed=(skinMat(row)*vec4(position+aDelta*mixF,1.)).xyz;`);
		};
		const kinds: [string, string, number][] = [["athlete", "athlete1", -1], ...Array.from({ length: 8 }, (_, i): [string, string, number] => [`hair${i}`, `hair${i}_1`, i])];
		for (const [near, far, hair] of kinds) {
			const mk = (m: RawMesh, layer: number | null, cast: boolean) => {
				const g = geometryOf(m), o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.receiveShadow = !cast && layer === null;
				if (layer !== null) o.layers.set(layer);
				if (cast) {
					o.castShadow = true; o.customDepthMaterial = depth; let n = 0;
					o.onBeforeShadow = () => { g.instanceCount = (g.userData.n as number) ?? n; }; o.onAfterShadow = () => { g.instanceCount = 0; };
					o.onBeforeRender = () => { g.instanceCount = 0; };
				}
				this.group.add(o); return g;
			};
			this.lods.push({ near: mk(asset.meshes[near]!, null, false), far: mk(asset.meshes[far]!, null, false), cast: mk(asset.meshes[far]!, null, true), mirror: mk(asset.meshes[far]!, REFLECT_LAYER, false), hair });
		}
	}
	dress(row: number, l: Look, name = ""): void {
		const o = (row * WIDTH + BONES * 3) * 4, set = (k: number, c: string, a: number) => { const v = rgb(c), i = o + k * 4; this.rows[i] = v[0]!; this.rows[i + 1] = v[1]!; this.rows[i + 2] = v[2]!; this.rows[i + 3] = a; };
		const field = l.kit.pattern === 0 || l.kit.pattern === 4 || l.kit.pattern === 5 ? luma(l.kit.a) : (luma(l.kit.a) + luma(l.kit.b)) / 2;
		set(0, l.skin, l.mix); set(1, l.kit.a, l.kit.pattern); set(2, l.kit.b, l.number); set(3, l.kit.shorts, 0); set(4, l.kit.socks, 0); set(5, l.hair, l.stubble); set(6, l.boot, row); set(7, l.eye, 0); set(8, l.kit.band, field < 0.32 ? 1 : 0);
		this.hair[row] = l.hairStyle;
		const canvas = this.names.canvas;
		if (canvas !== null) {
			const x = canvas.getContext("2d")!, y = (MAX_ROWS - 1 - row) * 64;
			x.fillStyle = "#000"; x.fillRect(0, y, 512, 64); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "700 50px 'Archivo Variable'";
			x.fillText(name.toUpperCase(), 256, y + 35, 480); this.names.tex.needsUpdate = true;
		}
	}
	/** `travel` is how far the athlete has gone, which is what works the folds of the kit along. */
	setBand(row: number, on: boolean, sweat: number, travel = 0): void { const o = (row * WIDTH + BONES * 3) * 4; this.rows[o + 9 * 4] = travel; this.rows[o + 3 * 4 + 3] = on ? 1 : 0; this.rows[o + 4 * 4 + 3] = sweat; }
	boneOffset(row: number): number { return row * WIDTH * 4; }
	/** Publish the pose texture and sort the drawn rows into near and far bodies. `apparent` is an athlete's height in screen heights. */
	commit(drawn: readonly number[], apparent: (row: number) => number): void {
		this.tex.needsUpdate = true;
		const near = new Set(drawn.filter((r) => apparent(r) > 0.17));
		for (const l of this.lods) {
			const mine = l.hair < 0 ? drawn : drawn.filter((r) => this.hair[r]! === l.hair);
			const fill = (g: THREE.InstancedBufferGeometry, rows: readonly number[], cast = false) => {
				const a = g.getAttribute("aRow") as THREE.InstancedBufferAttribute; rows.forEach((r, i) => { (a.array as Float32Array)[i] = r; }); a.needsUpdate = true;
				g.userData.n = rows.length; g.instanceCount = cast ? 0 : rows.length;
			};
			fill(l.near, mine.filter((r) => near.has(r))); fill(l.far, mine.filter((r) => !near.has(r))); fill(l.cast, mine, true); fill(l.mirror, mine);
		}
	}
	dispose(): void {
		const geometries = new Set<THREE.BufferGeometry>();
		this.group.traverse((object) => {
			if (object instanceof THREE.Mesh) geometries.add(object.geometry);
		});
		for (const geometry of geometries) geometry.dispose();
		this.material.dispose();
		this.depth.dispose();
		this.tex.dispose();
		this.digits.dispose();
		this.names.tex.dispose();
	}
}
