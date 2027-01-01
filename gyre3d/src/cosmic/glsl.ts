/**
 * Ultraviolet, and the coloured light that goes with it, for every material in the hall.
 *
 * Making neon things emissive is the obvious way and looks like it: no folds in a shirt, no shadow under a foot, everything
 * a sticker. Here the hall's two shadow-casting lamps turn ultraviolet and a surface gives back light in proportion to the
 * ultraviolet that reached it. Fluorescence keeps the shape of the thing that is glowing.
 *
 * Every function is prefixed `cz`: these are poured into shaders that already have noise, bands and hashes of their own.
 */
import type * as THREE from "three";
import { MIRROR, MOVERS } from "./desk";

type U = Record<string, { value: any }>;
/** Hue, small tools, and the pool under each lamp. */
export const CZ_TOOLS = /* glsl */`
uniform vec4 uCos;   // ultraviolet, the rig, the beat, the clock
float czh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec4 czh4(vec2 p){ vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
float czn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(czh(i),czh(i+vec2(1,0)),f.x),mix(czh(i+vec2(0,1)),czh(i+vec2(1,1)),f.x),f.y); }
/** Round the pigments: no browns, no pastels, and never the dull stretch between blue and green. */
vec3 czHue(float h){ vec3 c=clamp(abs(fract(h+vec3(0.,.6667,.3333))*6.-3.)-1.,0.,1.); c=c*c*(3.-2.*c); return c*vec3(1.35,1.05,1.6)+vec3(.02,.02,.05); }
float czWrap(float a){ return mod(a+9.42477796,6.2831853)-3.14159265; }`;
export const CZ_LIGHT = /* glsl */`
uniform vec4 uMir;                    // its turn, how strongly it is lit, how far it has come down
uniform vec3 uMovP[${MOVERS}]; uniform vec3 uMovD[${MOVERS}]; uniform vec3 uMovC[${MOVERS}];
uniform vec4 uOrb; uniform vec3 uOrbC; // the ball: where, how bright, in what colour
/** The spots a mirror ball throws. Each tile sends one, so the ball's own grid of tiles, turned, is the pattern on the wall. */
vec3 czMirror(vec3 p,vec3 n){ if(uMir.y<.002) return vec3(0.); vec3 d=p-vec3(0.,${MIRROR.y.toFixed(2)},0.); float l=length(d); d/=l; float face=dot(n,-d); if(face<=0.||d.y>.93) return vec3(0.);
 const float S=.118; float lat=asin(clamp(d.y,-1.,1.))/S, row=floor(lat), n_=max(3.,floor(cos((row+.5)*S)*6.2831853/S)), lon=fract(atan(d.x,d.z)/6.2831853+uMir.x/6.2831853+czh(vec2(row,3.)))*n_, col=floor(lon); vec4 h=czh4(vec2(col,row)+7.); if(h.x<.30) return vec3(0.);
 vec2 q=vec2(fract(lon),fract(lat))-.5-(h.yz-.5)*.36; q.x*=.92; float s=1.-smoothstep(.10,.26,length(q)); vec3 c=h.w<.40?vec3(.95,.95,1.15):h.w<.62?vec3(1.25,.12,.95):h.w<.84?vec3(.08,.85,1.25):vec3(1.3,.60,.06);
 return c*s*(.35+.9*h.x)*min(1.,face*1.8)*uMir.y; }
/** What the lamps, the mirror ball and the ball itself put on a surface. Not ultraviolet: it takes the surface's daylight colour. */
vec3 czLamps(vec3 p,vec3 n){ if(uCos.y<.002) return vec3(0.); vec3 s=czMirror(p,n);
 for(int i=0;i<${MOVERS};i++){ vec3 d=p-uMovP[i]; float l=length(d); d/=l; float c=dot(d,uMovD[i]); if(c>.9935) s+=uMovC[i]*smoothstep(.9935,.9972,c)*max(dot(n,-d),0.)*uCos.y; }
 return s; }
vec3 czOrb(vec3 p,vec3 n){ vec3 d=uOrb.xyz-p; float q=dot(d,d); if(q>30.) return vec3(0.); float l=sqrt(q); return uOrbC*uOrb.w*uCos.x*(.25+.75*max(dot(n,d/max(l,1e-3)),0.))/(1.+q*2.2)*smoothstep(30.,12.,q); }`;

/** A bowling alley's carpet: one motif to a cell, each its own colour, turn and size, with crumbs of confetti between. */
export const CZ_CARPET = /* glsl */`
float czSeg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,r=b-a; return length(q-r*clamp(dot(q,r)/dot(r,r),0.,1.)); }
/** Inigo Quilez's five-pointed star. */
float czStar(vec2 p,float r,float f){ const vec2 k=vec2(.809016994,-.587785252), j=vec2(-.809016994,-.587785252); p.x=abs(p.x); p-=2.*max(dot(k,p),0.)*k; p-=2.*max(dot(j,p),0.)*j; p.x=abs(p.x); p.y-=r; vec2 b=f*vec2(-k.y,k.x)-vec2(0.,1.); float h=clamp(dot(p,b)/dot(b,b),0.,r); return length(p-b*h)*sign(p.y*b.x-p.x*b.y); }
vec3 czCarpet(vec2 p,float cell,float fill){
 vec2 P=p/cell; float e=clamp((fwidth(P.x)+fwidth(P.y))*.7,.002,.4); vec2 g=floor(P); vec4 h=czh4(g+11.3); vec3 o=vec3(0.); float far=1.-smoothstep(.10,.34,e);
 if(h.x<fill){ float k=floor(h.x/fill*6.), a=h.w*6.2831853; vec2 q=fract(P)-.5-(h.yz-.5)*.20; q=mat2(cos(a),sin(a),-sin(a),cos(a))*q; float d=1.; vec3 c=czHue(h.y*7.13), c2=czHue(h.y*7.13+.38);
  if(k<.5){ float b=length(q)-.13; vec2 r=vec2(q.x,q.y*3.3-q.x*.5); float ring=abs(length(r)-.29)-.022; ring=(b<0.&&q.y>0.)?1.:ring; o+=c*(1.-smoothstep(0.,e,b))*(.55+.45*smoothstep(-.12,.12,q.x+q.y)); o=mix(o,c2,1.-smoothstep(0.,e*2.,ring)); return o*far; }          // a planet and its ring
  else if(k<1.5) d=abs(czStar(q,.30,.46))-.017;
  else if(k<2.5) d=max(abs(q.y-.075*sin(q.x*21.))-.020,abs(q.x)-.34);                                                                                      // a squiggle
  else if(k<3.5){ vec2 s=vec2(abs(q.x),q.y+.08); d=abs(max(s.x*.866+s.y*.5,-s.y)-.15)-.016; }                                                            // a triangle
  else if(k<4.5){ float r=length(q), t=atan(q.y,q.x); d=abs(fract(r*8.5-t/6.2831853)-.5)/8.5-.021; d=r>.29?1.:d; }                                         // a whirl
  else { d=length(q-vec2(.18,0.))-.062; for(int i=-1;i<=1;i++) d=min(d,czSeg(q,vec2(.10,float(i)*.055),vec2(-.30+.08*float(i*i),float(i)*.055))-.011); }  // a comet
  o=c*(1.-smoothstep(0.,e,d)); }
 vec2 P2=P*4.7+3.1; vec4 j=czh4(floor(P2)+40.); vec2 q2=fract(P2)-.5-(j.yz-.5)*.6; float e2=e*4.7; if(j.x<.16*step(.02,fill)) o+=czHue(j.w)*(1.-smoothstep(.06,.06+e2,length(q2)))*.7*(1.-smoothstep(.3,.9,e2))*step(dot(o,o),1e-4);
 return o*mix(.35,1.,far); }`;

export interface Paint {
	/** Names the program: two materials painted differently must not share one. */
	key: string;
	/** Sets `czF`, what fluoresces, and may set `czL`, what shines by itself. It has `czP`, `czN` (world) and `czA` (daylight colour). */
	glow: string; decl?: string; lambert?: boolean; /** Moving lamps as well as the mirror ball. */ lamps?: boolean;
}
/** Teach a lit material to fluoresce. In daylight `uCos` is zero and the picture is what it was. */
export const uvPaint = (m: THREE.Material, uniforms: U, p: Paint): void => {
	const was = m.onBeforeCompile, slot = p.lambert ? "material.diffuseColor" : "material.diffuseContribution";
	m.onBeforeCompile = (s, r) => {
		was.call(m, s, r); Object.assign(s.uniforms, uniforms);
		s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${CZ_TOOLS}${CZ_LIGHT}`)
			// After the material's own uniforms, which the artwork reads.
			.replace("void main() {", `${p.decl ?? ""}\nvoid main() {`)
			// Lambert is linear in its colour, so light the surface white, read what arrived, then give it its colour back.
			.replace("#include <lights_fragment_begin>", `vec3 czA=${slot}; ${slot}=vec3(1.);\n#include <lights_fragment_begin>`)
			.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n vec3 czE=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse; ${slot}=czA; reflectedLight.directDiffuse*=czA; reflectedLight.indirectDiffuse*=czA;`)
			.replace("#include <opaque_fragment>", /* glsl */`if(uCos.x+uCos.y>.001){ vec3 czP=cameraPosition-vViewPosition*mat3(viewMatrix), czN=normalize(normal*mat3(viewMatrix)), czF=vec3(0.), czL=vec3(0.); ${p.glow}
  outgoingLight+=czF*(czE.b*uCos.x)+czL*uCos.x+czA*(${p.lamps ? "czLamps(czP,czN)" : "czMirror(czP,czN)"}+czOrb(czP,czN)); }\n#include <opaque_fragment>`);
	};
	m.customProgramCacheKey = () => `cosmic:${p.key}`; m.needsUpdate = true;
};
/** The whole vocabulary, for shaders that are written from nothing. */
export const CZ_ALL = CZ_TOOLS + CZ_LIGHT;

/** The stands as a screen: 5,500 sticks, one to a seat, each told what to be by where it is. */
export const CZ_STANDS = /* glsl */`
uniform vec4 uStand;   // look, seconds into it, the Window's heading, how live the cone is
uniform vec4 uStandT;  // kind of moment, its age, what is left of it, the bearing it began on
uniform vec3 uStandC[4]; // each side's ink, then the moment's two
uniform vec4 uStandB;  // noise from home, from the visitors, the last seconds (-1), whose moment (-1 neither)
uniform sampler2D tStand;
vec3 czStand(float b,float row,float h){
 float T=uCos.w, v=row/18.; int L=int(uStand.x+.5); vec3 c;
 if(L==0) c=czHue(v*.30-T*.05)*(.22+.95*pow(.5+.5*cos(6.2831853*(v*1.25-T*.5)),3.));                                     // rings climbing, one to a bar
 else if(L==1){ float a=b*3.+v*4.5-T*.785398; c=mix(vec3(.05,.95,1.3),vec3(1.4,.10,.95),.5+.5*sin(b*3.-v*2.))*(.10+1.05*pow(.5+.5*cos(a),4.)); }  // a galaxy of three arms
 else if(L==2){ float n=6.2831853/24., s=floor(b/n); c=czHue(czh(vec2(s,floor(T*.5)))) * (.25+.8*step(.5,fract((s+floor(T))*.5))); }                 // blocks, trading places on the beat
 else if(L==3) c=mix(vec3(.12,.20,1.5),vec3(1.2,1.2,1.5),pow(.5+.5*sin(T*(1.4+h*2.6)+h*80.),14.))*(.30+1.2*pow(.5+.5*sin(T*(1.4+h*2.6)+h*80.),14.));    // a night sky
 else { float w=sin(b*4.+T*.785398)*.30+.5; c=mix(czHue(b/6.2831853*2.+T*.03),vec3(1.4,.9,1.5),exp(-abs(v-w)*9.))*(.14+1.2*exp(-abs(v-w)*5.)); }        // one long wave
 // The two ends wear their colours, louder as they do.
 float mine=cos(b)>-.35?0.:1., loud=mine<.5?uStandB.x:uStandB.y; c=mix(c,(mine<.5?uStandC[0]:uStandC[1])*(.45+.8*step(.45,fract(v*3.-T*2.))),smoothstep(.12,.6,loud)*.85);
 // The Window looks out over them like a lighthouse.
 float rel=abs(czWrap(b-uStand.z)); c=mix(c,vec3(1.7,.80,.14)*(.7+.5*h),(1.-smoothstep(.56,.68,rel))*uStand.w*.78);
 if(uStandB.z>-.5) c=mix(c,vec3(1.6,.28,.04),.75)*step(fract(-T*1.)*1.05,1.-v*.9+.05);
 if(uStandT.x>.5){ float d=abs(czWrap(b-uStandT.w))*30., front=uStandT.y*46., in_=smoothstep(front+1.5,front-1.5,d), out_=clamp(uStandT.z*1.6,0.,1.)*step(h,uStandT.z*1.4); vec3 A=uStandC[2],B=uStandC[3]; vec3 g=A*(.05+.10*pow(.5+.5*cos(d*.35-T*6.2831853),2.));
  float u=fract((b-uStandT.w)/6.2831853*4.+.5), t=textureLod(tStand,vec2(u,(row+.5)/19.),0.).r; g=mix(g,mix(vec3(1.5),B*1.6,.35),smoothstep(.35,.6,t)); g*=mix(1.,1.35,step(.5,t)); g+=A*2.2*exp(-abs(d-front)*.35); c=mix(c,g,in_*out_); }
 return c; }`;
