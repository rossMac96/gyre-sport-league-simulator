/** The floor of section 3: smoked oak in the Field, painted Cinder, Ring, Collar hatch, every line in the shader so it is sharp from any seat. */
import * as THREE from "three";
import { GLOW_LOOKUP } from "../led/glsl";
import type { Stage } from "../render/stage";

const numerals = (): THREE.Texture => {
	const c = document.createElement("canvas"); c.width = 1536; c.height = 128; const x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#fff"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.font = "750 124px 'Archivo Variable'";
	for (let i = 1; i <= 12; i++) x.fillText(String(i), (i % 12) * 128 + 64, 108); const t = new THREE.CanvasTexture(c); t.anisotropy = 16; return t;
};
export const FLOOR_NOISE = /* glsl */`float fh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float fn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y); }`;

export class Floor {
	readonly mesh: THREE.Mesh; readonly uniforms: Record<string, { value: any }>;
	constructor(stage: Stage, glow: Record<string, { value: any }>) {
		const U = this.uniforms = { tMirror: { value: stage.mirror.texture }, uMirror: { value: stage.mirrorMatrix }, tNum: { value: numerals() }, uHead: { value: 0 }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color("#fff") }, uCone: { value: 1 }, uMirrorOn: { value: 1 }, ...glow };
		stage.onMirror = () => { U.tMirror.value = stage.mirror.texture; };
		const m = new THREE.MeshStandardMaterial({ color: "#fff", roughness: 0.36, metalness: 0, envMapIntensity: 0 });
		m.onBeforeCompile = (s) => {
			Object.assign(s.uniforms, U);
			s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vW; varying vec4 vM; uniform mat4 uMirror;`).replace("#include <begin_vertex>", `#include <begin_vertex>\n vec4 wq=modelMatrix*vec4(position,1.); vW=wq.xyz; vM=uMirror*wq;`);
			s.fragmentShader = s.fragmentShader.replace("#include <common>", /* glsl */`#include <common>
varying vec3 vW; varying vec4 vM; uniform sampler2D tMirror; uniform sampler2D tNum; uniform float uHead; uniform float uFlash; uniform vec3 uFlashCol; uniform float uCone; uniform float uMirrorOn; ${GLOW_LOOKUP} ${FLOOR_NOISE}
float gRough=.4; float gGloss=1.;
float band(float r,float a,float b){ float w=fwidth(r)*.8; return smoothstep(a-w,a+w,r)*(1.-smoothstep(b-w,b+w,r)); }
vec3 paint(vec3 w){ float r=length(w.xz), b=atan(w.x,-w.z); vec3 c;
 // boards run round the Keep in courses, butt joints staggered
 float course=floor(r/.115), cf=fract(r/.115); float per=floor(6.2832*r/1.75); float sh=fh(vec2(course,7.)); float al=fract((b/6.2832+.5)*per+sh); float id=floor((b/6.2832+.5)*per+sh); float tone=fh(vec2(id,course));
 float arc=(b+3.1416)*r; float grain=fn(vec2(arc*3.+tone*90.,r*190.))*.6+fn(vec2(arc*.9+tone*40.,r*46.))*.4; float fw=fwidth(r)/.115; float seam=(1.-smoothstep(.0,.05+fw,cf))*.8+(1.-smoothstep(.0,.004+fw*.15,al))*.6; seam*=1.-smoothstep(.25,.9,fw);
 vec3 oak=mix(vec3(.340,.205,.108),vec3(.470,.300,.170),tone*.75+.25*fh(vec2(tone,3.))); oak*=.74+.46*mix(grain,.5,smoothstep(.15,.8,fw)); oak*=1.-.55*seam; c=oak; gRough=.27+.16*grain+.15*seam;
 float wear=fn(w.xz*1.7)*.5+fn(w.xz*6.)*.5;
 vec3 cinder=vec3(.018,.066,.125)*(.88+.24*wear), ring=vec3(.050,.170,.262)*(.9+.2*wear), verge=vec3(.018,.060,.108)*(.88+.24*wear);
 float e=fwidth(r)*.8;
 c=mix(c,cinder,1.-smoothstep(8.-e,8.+e,r)); c=mix(c,ring,1.-smoothstep(3.-e,3.+e,r)); c=mix(c,verge,smoothstep(16.05-e,16.05+e,r)); float painted=max(1.-step(8.,r),step(16.05,r)); gRough=mix(gRough,.34+.12*wear,painted);
 // Collar: raised rubber, cross-hatched
 float hx=abs(fract((w.x+w.z)*4.2)-.5),hy=abs(fract((w.x-w.z)*4.2)-.5); float hw=fwidth(w.x)*4.2+.001; float hatch=max(1.-smoothstep(.055,.055+hw,hx),1.-smoothstep(.055,.055+hw,hy)); vec3 rub=mix(vec3(.022),vec3(.50,.070,.040),hatch*.85); float inC=1.-smoothstep(1.45-e,1.45+e,r); c=mix(c,rub,inC); gRough=mix(gRough,.85,inC); gGloss=mix(1.,.08,inC);
 vec3 line=vec3(.78,.80,.80);
 c=mix(c,vec3(.62,.05,.03),band(r,1.45,1.5)); c=mix(c,line,band(r,2.95,3.)); c=mix(c,line,band(r,7.925,8.));
 float dash=step(.5,fract(b/6.2832*60.)); c=mix(c,line*.9,band(r,14.95,15.)*dash);
 // clock marks at 17.5: twelve is fixed, numerals read from the Keep
 float hr=b/6.2832*12.; float k=floor(hr+.5); float lx=(hr-k)/12.*6.2832*r; float ly=r-17.12; float kk=mod(k+12.,12.); vec2 q=vec2(lx/.52+.5,ly/.52+.5); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ float n=textureGrad(tNum,vec2((kk+q.x)/12.,q.y),dFdx(vec2(lx/.52/12.,ly/.52)),dFdy(vec2(lx/.52/12.,ly/.52))).r; c=mix(c,kk<.5?vec3(.95,.42,.06):line,n); }
 float tick=1.-smoothstep(.02,.02+fwidth(lx),abs(lx)); c=mix(c,line*.8,tick*band(r,16.05,16.38));
 return c; }`)
				.replace("#include <color_fragment>", `diffuseColor.rgb=paint(vW);`)
				.replace("#include <roughnessmap_fragment>", `float roughnessFactor=gRough;`)
				.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
 // Varnish under a lamp blooms, it does not burn out: the glint is held to what a camera could expose for.
 { vec3 h=reflectedLight.directSpecular; reflectedLight.directSpecular=h/(1.+2.2*max(h.r,max(h.g,h.b))); vec3 d=reflectedLight.directDiffuse; float m=max(d.r,max(d.g,d.b)); reflectedLight.directDiffuse=d*(m>.45?(.45+(m-.45)/(1.+1.8*(m-.45)))/m:1.); }`)
				.replace("#include <opaque_fragment>", /* glsl */`{ vec3 V=normalize(cameraPosition-vW); float fr=.035+.965*pow(1.-max(V.y,0.),5.); vec2 u=vM.xy/vM.w; u+=(vec2(fn(vW.xz*21.),fn(vW.xz*21.+9.))-.5)*.0035;
  float lod=clamp(1.2+gRough*4.,0.,5.); vec3 m=vec3(0.); float mw=0.; for(int i=-3;i<=3;i++){ float k=1.-abs(float(i))*.2; m+=min(textureLod(tMirror,u+vec2(0.,float(i)*(.006+gRough*.020)),lod+1.).rgb,vec3(2.2))*k; mw+=k; } m/=mw; outgoingLight+=m/(1.+.35*max(m.r,max(m.g,m.b)))*clamp(fr*1.5+.02,0.,.75)*gGloss*uMirrorOn;
  float r=length(vW.xz), b=atan(vW.x,-vW.z); float d=abs(mod(b-uHead+9.42477796,6.2831853)-3.14159265); float w=.012/max(r,1.)+fwidth(d); float edge=(1.-smoothstep(w,w*2.,abs(d-.62832)))*smoothstep(1.6,3.,r)*(1.-smoothstep(13.,16.,r)); outgoingLight+=vec3(1.,.62,.28)*edge*.17*uCone;
  outgoingLight+=uFlashCol*uFlash*exp(-r*.2)*.22;
  // The coping is a strip of light 0.86 m tall standing at 18 m: what it lays on the floor falls away as the angle it fills does.
  float wd=max(18.-r,.05), fill=1.-wd/sqrt(wd*wd+.74); vec3 lit=mix(glow(b,0.),glow(b,1.),smoothstep(.4,3.5,wd)); outgoingLight+=diffuseColor.rgb*(lit*(fill*1.9+.055*exp(-wd*.16))+glow(b,2.)*.02); }
 #include <opaque_fragment>`);
		};
		const g = new THREE.CircleGeometry(18.05, 128); g.rotateX(-Math.PI / 2); this.mesh = new THREE.Mesh(g, m); this.mesh.receiveShadow = true;
	}
}
