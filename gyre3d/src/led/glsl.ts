/**
 * What the lamps draw. One fragment is one lamp: it knows the board it is on, how far along it, and its true bearing.
 *
 * Studio spots, solid lettering, travelling objects, fire and confetti are the LED kit's (./kit, pinned from
 * sports-league-kit). `fitCell`, the composed takeover and the lamp-package board face follow that repo's Overdrive
 * boards. The Window clock, the bearing-true sweep, the shot's run to the Window, the ticker, blades, crown and oculus are Gyre's.
 *
 * Lengths are board heights, so nothing is stretched. Every division and power is guarded: Metal runs the branch not
 * taken, and one NaN goes black through the bloom.
 */
import { GLYPHS, GLYPH_ROWS_PER_SET, GLYPH_SETS, SDF_SPREAD, WORD_ROWS } from "./kit/art.js";
import { kitDefines, KIT_FX, KIT_HERO3D, KIT_PARADE, KIT_SAMPLERS, KIT_STUDIO, KIT_TOOLS, KIT_UNIFORMS } from "./kit/glsl.js";
import { GATE, LANES } from "./layout";
import { SPONSORS } from "./sponsors";

const f = (x: number): string => x.toFixed(5);
export const SHOW_VERTEX = /* glsl */`
attribute vec4 aShow;   // along the lane, up it (0..1), kind, lane length: board heights
attribute vec4 aAt;     // bearing, lamps up the board, which one of its kind, -
varying vec4 vShow; varying vec4 vAt;
void main(){ vShow=aShow; vAt=aAt; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

export const SHOW_FRAGMENT = /* glsl */`
precision highp float;
${kitDefines({ sponsors: SPONSORS.length, glyphs: GLYPHS.length, glyphRowsPerSet: GLYPH_ROWS_PER_SET, glyphSets: GLYPH_SETS.length, wordRows: WORD_ROWS, spread: SDF_SPREAD })}
${KIT_UNIFORMS}
uniform float uTime; uniform float uCosmic;
uniform vec4 uKeep;      // heading, turning rate (rad/s, signed), how live the cone is, -
uniform vec4 uGame;      // home, away, seconds left, side in possession (-1 none)
uniform vec4 uMoodL;     // home, away, how much play wants the boards quiet, last seconds (-1)
uniform vec4 uTake;      // id, age, remaining, wave speed (m/s)
uniform vec4 uTakeB;     // bearing it began on, side (-1 both), -, -
uniform vec3 uTakeC[3];  // colour, second colour, ink
uniform vec4 uTakeL;     // hero width, captions at, whole width, -
uniform vec4 uShot;      // strength, thrown from (bearing), progress, side
uniform vec4 uBall;      // bearing, radius, strength, -
uniform vec3 uClub[6];   // home colour, second, ink; the visitors' after
uniform float uNear[5];  // by kind: near enough for solids
uniform sampler2D tFeed; uniform float uFeed;
varying vec4 vShow; varying vec4 vAt;
${KIT_TOOLS}${KIT_SAMPLERS}${KIT_STUDIO}${KIT_PARADE}${KIT_FX}${KIT_HERO3D}
#define TAU 6.2831853
#define CONE .6283185
#define RH ${f(LANES.coping.r / LANES.coping.h)}
const vec3 AMBER=vec3(1.,.46,.09), HOT=vec3(1.6,1.05,.5);
vec3 knee(vec3 c,float k,float give){ c=max(c,0.); float L=lum(c); return L>k?c*(k+(L-k)/(1.+(L-k)*give))/max(L,1e-4):c; }
vec3 club(float s,int j){ return s<.5?uClub[j]:uClub[3+j]; }
float box1(float x,float a,float b){ return step(a,x)*step(x,b); }
float dirOf(){ return uKeep.y<0.?-1.:1.; }

/** Minutes and seconds, centred. (fill, glow) */
vec2 clockAt(float s,vec2 p,float cx,float yb,float h,float lod){
  s=ceil(max(s,0.)); float m=floor(s/60.+1e-4), r=s-m*60., a=adv(1.,digitCode(0.))*h, w=.34*h; vec2 o=vec2(0.);
  float m1=floor(m/10.+1e-4), m0=m-m1*10., s1=floor(r/10.+1e-4), s0=r-s1*10.; float x=cx-(a*(m1>.5?4.:3.)+w)*.5;
  if(m1>.5){ o=max(o,sign1(1.,digitCode(m1),p,x+a*.5,yb,h,lod)); x+=a; }
  o=max(o,sign1(1.,digitCode(m0),p,x+a*.5,yb,h,lod)); x+=a; o=max(o,sign1(1.,38.,p,x+w*.5,yb,h,lod)); x+=w;
  o=max(o,sign1(1.,digitCode(s1),p,x+a*.5,yb,h,lod)); x+=a; return max(o,sign1(1.,digitCode(s0),p,x+a*.5,yb,h,lod)); }

// ---- sponsors ----
vec3 lockupFlat(float k,vec2 q,float t,float W,float dpx){ int i=int(k+.5)*3; vec3 bg=uPal[i],fg=uPal[i+1],ac=uPal[i+2]; float h=.8*min(1.,(W-.2)/6.4); vec4 s=spon(k,step(.6,fract(t/12.)),vec2(q.x/(8.*h)+.5,(q.y-.5)/h+.5),lodFor(128.,h,dpx)); vec3 c=mix(bg*.6,bg*1.15,q.y); c+=fg*s.b*.2; c=mix(c,fg*1.1,s.r); return mix(c,ac*1.2,s.g); }
vec3 sponsorAt(float k,vec2 q,float t,float W,float dpx,bool near){ return near?knee(spot(k,q,t,dpx,W),.8,2.2):lockupFlat(k,q,t,W,dpx); }
// ---- cosmic night: what a bowling alley puts on its screens ----
float czPin(vec2 p){ p.x=abs(p.x); float w=mix(.085,.150,smoothstep(.0,.30,p.y))*(1.-smoothstep(.34,.70,p.y))+.052*smoothstep(.40,.66,p.y)+.030*exp(-pow((p.y-.86)*7.5,2.)); return max(p.x-w,max(-p.y,p.y-.97)); }
vec3 czSky(vec2 p,float t,float dpx){ vec3 c=mix(vec3(.10,.01,.16),vec3(.010,.006,.075),p.y); vec2 q=p*vec2(5.,5.); vec2 g=vec2(q.x+t*.7,q.y), i=floor(g); float r=h21(i); vec2 d=fract(g)-.5-(vec2(h21(i+7.),h21(i+13.))-.5)*.6; float l=length(d)*(dpx>40.?1.:.8); return c+mix(vec3(.5,.8,1.6),vec3(1.6,.9,.6),h21(i+3.))*step(.62,r)*exp(-l*l*160.)*(.6+.4*sin(t*2.+r*40.))*1.3; }
/** A pin deck, a ball the length of the panel, and what one does to the other, every eight seconds. */
vec3 czLane(vec2 q,float W,float t,float dpx){
  float s=mod(t,8.), hit=2.9, x=q.x/W*2.; vec3 c=czSky(q,t,dpx); float z=.30; c=mix(c,mix(vec3(.05,.01,.20),vec3(.30,.03,.40),q.y/z),step(q.y,z)); c+=vec3(1.1,.08,.95)*(exp(-abs(q.y-z)*50.)+.5*step(q.y,z)*exp(-abs(fract((q.x)*1.2-t*1.4)-.5)*30.)); float a=1.5/dpx;
  for(int i=0;i<6;i++){ float k=float(i), x0=W*.5-2.25+k*.34, dt=max(0.,s-hit-k*.045); vec2 o=vec2(x0+dt*(2.2+1.3*h21(vec2(k,1.))),.24+dt*(2.1+1.2*h21(vec2(k,2.)))-dt*dt*3.6); float an=-dt*(5.+4.*h21(vec2(k,3.))); if(s>6.6){ o=vec2(x0,.24+1.1*(1.-smoothstep(6.6,7.5,s))); an=0.; } vec2 d=q-o-vec2(0.,.31); d=vec2(d.x*cos(an)+d.y*sin(an),-d.x*sin(an)+d.y*cos(an))/.62+vec2(0.,.5); float f=czPin(d), on=1.-smoothstep(-a,a,f*.62); float neck=box1(d.y,.60,.66)+box1(d.y,.70,.75); c=mix(c,mix(vec3(1.0,1.1,1.5),vec3(1.6,.06,.35),neck),on); c+=vec3(.25,.3,.7)*exp(-max(f,0.)*14.)*.22; }
  float bx=mix(-W*.5-.6,W*.5+3.,s/hit*.78), r=.33; vec2 d=q-vec2(bx,.24+r); float l=length(d); if(l<r+.6){ float ro=-(bx)/r; vec2 e=vec2(d.x*cos(ro)-d.y*sin(ro),d.x*sin(ro)+d.y*cos(ro)); float sw=.5+.5*sin(atan(e.y,e.x)*3.+l*16.); vec3 bc=mix(vec3(.45,1.5,.05),vec3(.02,.75,1.4),sw)*(.55+.6*sat(1.-length(d-vec2(-.1,.12))*2.6)); float hole=min(min(length(e-vec2(.09,.13)),length(e-vec2(-.05,.15))),length(e-vec2(.0,.02))); bc*=smoothstep(.030,.045,hole); c=mix(c,bc,1.-smoothstep(r-a,r+a,l)); c+=vec3(.5,1.4,.1)*exp(-max(l-r,0.)*9.)*.35*step(r,l); }
  float st=smoothstep(3.3,3.5,s)*(1.-smoothstep(6.1,6.5,s)); c+=vec3(1.5,.5,.1)*exp(-pow((s-hit-.1)*5.,2.))*exp(-abs(q.x-W*.5+1.6)*.9)*1.4; float w=wordW(8.)*.60; if(w<W-1.){ vec2 k=words(8.,q,-w*.5-min(1.,(W-w)*.2),.24,.60,dpx); c=c*(1.-.55*st*step(abs(q.x),w*.6))+(vec3(.04,1.1,1.5)*k.x+vec3(.6,.05,.8)*k.y*.8)*st; } return c; }
/** A sun going down behind a grid, and the night's name over it. */
vec3 czSunset(vec2 q,float W,float t,float dpx){
  float y=q.y, hz=.34; vec3 c=czSky(q,t,dpx); vec2 d=vec2(q.x,(y-hz)); float r=length(d), sun=(1.-smoothstep(.56,.56+2./dpx,r))*step(hz,y), cut=step(.30,fract((y-hz)*11.-t*.35)+smoothstep(.1,.5,y-hz)); c=mix(c,mix(vec3(1.6,.07,.70),vec3(1.6,1.0,.10),sat((y-hz)*1.9)),sun*cut); c+=vec3(1.2,.10,.7)*exp(-max(r-.56,0.)*3.4)*.30*step(hz,y);
  if(y<hz){ float dep=.10/max(hz-y,.004), gx=abs(fract(q.x*dep*1.6)-.5), gz=abs(fract(dep*1.3+t*.9)-.5); float fade=sat((hz-y)*7.); c=vec3(.035,.004,.10)+vec3(.05,.9,1.4)*(smoothstep(.44,.5,gx)+smoothstep(.40,.5,gz))*fade*.8; } c+=vec3(1.4,.2,1.)*exp(-abs(y-hz)*60.);
  float w=wordW(8.)*.52; vec2 k=words(8.,q,W*.25-w*.5+.3,.42,.52,dpx); if(W>w*1.7){ c*=1.-.6*k.y; c+=vec3(1.4,1.4,1.9)*k.x+vec3(1.2,.06,.9)*k.y*.7; } return c; }
/** The whole ring of the fascia as one lane: planets, and a ball that takes sixteen seconds to go past. */
vec3 czRing(vec2 p,float t,float dpx){ vec3 c=czSky(p*vec2(1.,1.),t*.6,dpx); float u=16., i=floor((p.x+t*.5)/u); vec2 q=vec2(mod(p.x+t*.5,u)-u*.5,p.y); float k=h21(vec2(i,5.)), r=.26+.12*k; vec2 d=q-vec2(-3.4+k*2.,.5); float l=length(d); vec3 hue=.5+.5*cos(TAU*(k+vec3(0.,.33,.67))); c=mix(c,hue*1.3*(.35+.9*sat(.6-dot(d,vec2(.9,-.9))))*(.75+.25*sin(d.y*46.+sin(d.x*9.)*2.)),1.-smoothstep(r-1./dpx,r+1./dpx,l)); vec2 e=vec2(d.x*.95+d.y*.31,(d.y*.95-d.x*.31)*4.2); float rg=abs(length(e)-r*1.75); c+=hue.brg*1.2*(1.-smoothstep(.03,.05,rg))*(1.-step(0.,-e.y)*step(l,r)); float w=wordW(8.)*.62; vec2 a=words(8.,q,1.6,.2,.62,dpx); c*=1.-.5*a.y; c+=vec3(.10,1.2,1.5)*a.x+vec3(1.2,.05,.9)*a.y*.6; return c; }
/** One panel in three, and one sweep of the fascia in four, has the night on it. The rest are still paid for. */
/** A panel's own turn: fourteen seconds each, then the lamps hand over in a scan that runs the way the Keep is turning. */
vec3 panel(float idx,vec2 q,float W,float dpx,bool near){
  float ph=uTime+idx*.35, cyc=floor(ph/14.), t=ph-cyc*14.; float k=mod(idx+cyc*3.,float(NSPON)), o=mod(idx+(cyc-1.)*3.+float(NSPON),float(NSPON)); vec3 c; float cz=mod(idx+cyc,3.); if(uCosmic>.5&&cz<.5) c=knee(mod(floor((idx+cyc)/3.),2.)<.5?czLane(q,W,uTime,dpx):czSunset(q,W,uTime,dpx),.8,1.6); else c=sponsorAt(k,q,t,W,dpx,near); if(t>.7) return c;
  float x=(q.x/W+.5); x=dirOf()>0.?x:1.-x; float e=t/.6*1.3-.15, into=step(x+(h21(floor(q*dpx*.5)+cyc)-.5)*.22,e); vec3 was=lockupFlat(o,q,0.,W,dpx); return mix(was,c,into)+AMBER*2.*exp(-abs(x-e)*36.)*(1.-sat(t/.65)); }

// ---- the Window clock: at every hour of the dial, how long until the Window opens there, or how long it stays ----
vec3 station(vec2 q,float b,float dpx){
  float s=dirOf(), sp=abs(uKeep.y), rel=wrapA(b-uKeep.x)*s; bool open=abs(rel)<CONE; bool moving=sp>.02; sp=max(sp,.02);
  float wait=(open?rel+CONE:mod(rel-CONE,TAU))/sp, whole=(open?2.*CONE:TAU-2.*CONE)/sp, u=sat(wait/max(whole,.1)); float soon=open?0.:sat(1.-wait/4.)*step(.5,uKeep.z);
  vec3 ink=open?vec3(.05,.02,.0):mix(vec3(.36,.60,.80),AMBER*1.5,soon); vec3 c=open?mix(AMBER*.75,AMBER*1.25,q.y):vec3(.006,.012,.020)+AMBER*soon*.16*(.6+.4*sin(uTime*9.));
  // the dial empties as the wait does
  vec2 d=(q-vec2(-.92,.5)); float r=length(d), a=atan(d.x*s,d.y); a=a<0.?a+TAU:a; float ring=smoothstep(.36,.34,r)*smoothstep(.19,.21,r); float on=step(a,u*TAU); c=mix(c,ink*mix(.16,1.,on),ring); c=mix(c,ink,smoothstep(.09,.07,r));
  float h=.80, lod=lodFor(128.,h,dpx); if(moving){ vec3 n=number(ceil(wait),1.,q,.52,.5-h*.47,h,lod); c+=ink*n.y*(open?0.:.35); c=mix(c,open?vec3(.02,.008,0.):ink*1.25+.12*(1.-soon),n.x); } else { c=mix(c,ink*.5,box1(q.x,.2,.84)*box1(q.y,.46,.54)); }
  return c*smoothstep(1.7,1.66,abs(q.x)); }

/** The live cone, true on every board that carries it: a bar of amber, a bright leading edge, arrows ahead of it. k: how strongly. */
vec3 window_(vec3 c,float b,float y,float m,float k){
  float s=dirOf(), rel=wrapA(b-uKeep.x)*s, in_=1.-smoothstep(CONE-.006,CONE+.006,abs(rel)); float on=uKeep.z*k; float rail=max(step(y,.075),step(.925,y));
  c=mix(c,c*1.12+AMBER*.10*(1.-abs(y-.5)),in_*on); c=mix(c,mix(AMBER*1.5,HOT*1.4,exp(-abs(rel)*5.)),rail*in_*on); float ahead=(rel-CONE)*m; // metres in front of the leading edge
  c+=HOT*1.8*exp(-abs(ahead)*7.)*on+AMBER*.8*exp(-abs((-rel-CONE)*m)*9.)*on; if(ahead>0.&&ahead<4.5){ float v=fract(ahead*1.1+abs(y-.5)*1.1-uTime*1.6); c+=AMBER*1.3*smoothstep(.62,.68,v)*(1.-smoothstep(.92,.97,v))*exp(-ahead*.7)*on; } return c; }

vec3 coping(vec2 p,float b,float dpx,bool near){
  float hr=b/TAU*12., n=floor(hr+.5), off=(b-n*TAU/12.)*RH; bool gate=mod(n,6.)<.5; if(!gate&&abs(off)<1.7) return station(vec2(off,p.y),n*TAU/12.,dpx);
  float g=floor(hr), l=mod(g,6.)<.5?g*TAU/12.+${f(GATE)}:g*TAU/12.+1.7/RH, r=mod(g,6.)>4.5?(g+1.)*TAU/12.-${f(GATE)}:(g+1.)*TAU/12.-1.7/RH; return panel(g,vec2((b-(l+r)*.5)*RH,p.y),(r-l)*RH,dpx,near)*mix(1.,.60,uMoodL.z); }

// ---- the fascia ----
vec3 ticker(vec2 p,float dpx){
  float wh=wordW(0.)*.62, wa=wordW(1.)*.62, U0=wh+wa+15.4, U=224./max(1.,floor(224./U0)), x=mod(p.x+uTime*.9,U); vec2 q=vec2(x,p.y); vec3 A=uClub[0],B=uClub[3]; vec3 c=mix(vec3(.004,.010,.022),vec3(.012,.026,.050),p.y);
  float xs=1.1+wh+.4; // home block, score, visitors, clock
  c=mix(c,A*(.65+.5*p.y),box1(x,0.,xs)); float xb=xs+5.; c=mix(c,B*(.65+.5*p.y),box1(x,xb,xb+wa+1.5)); vec4 k=crest(0.,q,vec2(.55,.5),.84,dpx); c=mix(c,k.rgb*1.1,k.a); k=crest(1.,q,vec2(xb+wa+.95,.5),.84,dpx); c=mix(c,k.rgb*1.1,k.a);
  c=mix(c,uClub[2]*1.15,words(0.,q,1.1,.19,.62,dpx).x); c=mix(c,uClub[5]*1.15,words(1.,q,xb+.35,.19,.62,dpx).x);
  float lod=lodFor(128.,.84,dpx); vec3 h=number(uGame.x,1.,q,xs+1.35,.105,.84,lod),a=number(uGame.y,1.,q,xs+3.65,.105,.84,lod); c+=AMBER*max(h.y,a.y)*.25; c=mix(c,vec3(1.35),max(h.x,a.x)); c=mix(c,AMBER*1.3,box1(x,xs+2.3,xs+2.7)*box1(p.y,.46,.55));
  float xc=xb+wa+1.5+2.5; vec2 t=clockAt(uGame.z,q,xc,.135,.78,lod); c+=AMBER*t.y*.3; c=mix(c,AMBER*1.5,t.x); c=mix(c,vec3(.45,.72,.95),words(9.,q,xc+2.05,.22,.56,dpx).x*step(x,U-.4)); return c; }
vec3 factLine(vec2 p,float dpx){ float w=wordW(4.)*.7+wordW(7.)*.5+4.6, U=224./max(1.,floor(224./max(w,8.))), x=mod(p.x-uTime*1.4,U); vec2 q=vec2(x,p.y); vec3 c=mix(vec3(.004,.012,.026),vec3(.012,.034,.062),p.y); c+=vec3(.05,.12,.18)*ppow(.5+.5*sin(p.x*TAU*8./224.-uTime*1.1),12.); vec2 a=words(4.,q,.4,.15,.7,dpx); c=mix(c+vec3(.1,.3,.5)*a.y*.4,vec3(1.2),a.x); float xm=.4+wordW(4.)*.7+1.4; c=mix(c,AMBER*1.3,words(7.,q,xm+.8,.25,.5,dpx).x); float r=length(q-vec2(xm+.25,.5)), an=atan(q.x-xm-.25,q.y-.5); return mix(c,abs(wrapA(an-uTime*.8))<CONE?AMBER*1.4:vec3(.5),smoothstep(.30,.28,r)*smoothstep(.15,.17,r)); }
/** The hall's own noise, drawn: each side's meter runs in the half of the bowl its people sit in. */
vec3 roar(vec2 p,float b,float dpx){ float s=cos(b)>-.35?0.:1., m=s<.5?uMoodL.x:uMoodL.y, i=floor(p.x*4.); float l=.10+sat(m*1.1)*(.35+.65*vnoise(vec2(i*.6,uTime*7.)))*(.7+.3*sin(b*3.+uTime*2.)); float seg=step(.22,fract(p.y*7.))*step(.2,fract(p.x*4.)); vec3 c=vec3(.006,.010,.018)+club(s,0)*.10; return mix(c,mix(club(s,0)*1.25,vec3(1.3),smoothstep(.55,1.,p.y)),seg*step(p.y,l)); }
vec3 fascia(vec2 p,float b,float dpx,bool near){
  float cyc=floor(uTime/16.), t=uTime-cyc*16., m=mod(cyc,4.); vec3 c; float tour=mod(floor(cyc/4.),3.);
  if(uCosmic>.5&&m>.5&&m<1.5) c=knee(czRing(p,t+cyc*16.,dpx),.8,1.6); else if(m<.5||m>1.5&&m<2.5) c=uGame.z<0.?factLine(p,dpx):ticker(p,dpx); else if(m<1.5) c=near?knee(tour<.5?parade(0.,3.,p,t,dpx):tour<1.5?parade(4.,0.,p,t,dpx):parade(6.,2.,p,t,dpx),.8,2.2):lockupFlat(tour<.5?0.:tour<1.5?4.:6.,vec2(mod(p.x-t*2.,8.)-4.,p.y),t,8.,dpx); else c=mix(factLine(p,dpx),roar(p,b,dpx),step(.55,max(uMoodL.x,uMoodL.y)));
  c*=smoothstep(0.,.35,t)*smoothstep(16.,15.65,t); if(uGame.w>-.5){ float e=step(p.y,.07); c=mix(c,club(uGame.w,0)*(.5+1.3*ppow(.5+.5*sin(p.x*TAU*28./224.-uTime*5.*dirOf()),8.)),e); } return c*mix(1.,.78,uMoodL.z); }

// ---- a moment that takes the hall ----
vec3 ground(int m,vec2 p,float along,float lt,float d,float b){
  vec3 A=uTakeC[0],B=uTakeC[1],c;
  if(m<=2){ float v=fract((d-abs(p.y-.5)*1.1)*.42-lt*1.5), on=smoothstep(.48,.52,v)*(1.-smoothstep(.94,.98,v)); c=mix(A*.30,A*1.05,on)*(.8+.4*p.y); c+=B*.5*exp(-abs(fract(d*.045-lt*.7)-.5)*26.); if(m==2) c=mix(c,flames(vec2(along*.5,p.y*1.1),lt,A,B),.62*smoothstep(.2,.8,lt)); }
  else if(m==3){ float k=fract(along*.42), shut=smoothstep(0.,.16,lt); c=mix(A*.35,A*.95,step(abs(p.y-.5),.5*shut)*step(.08,k)); c=mix(c,B*.9,step(k,.08)); c+=vec3(1.4)*exp(-max(lt-.12,0.)*9.)*step(.12,lt); }
  else if(m==4||m==5){ float s=step(.5,fract((along+p.y*.9)*.5-lt*.5)); c=mix(vec3(.16,.006,.004),vec3(.95,.05,.02),s)*(m==5?.6+.4*step(.5,fract(lt*2.5)):1.); c*=.45+.55*step(.86,abs(p.y-.5)*2.); }
  else if(m==6){ float a=wrapA(b-uKeep.x)*dirOf(), w=fract(a/TAU*9.-lt*.55); c=mix(vec3(.010,.030,.055),AMBER*.9,smoothstep(.55,1.,w)*.7); c+=HOT*exp(-abs(1.-w)*30.)*.7; }
  else if(m==7){ float ray=ppow(max(0.,sin(b*18.+lt*.7)),3.); c=A*(.35+.7*ray*p.y+.25*p.y); c+=confetti(vec2(along*.35,p.y),lt,A,B)*.9; }
  else { vec3 h=uTakeB.y<-.5?(cos(b)>0.?uClub[0]:uClub[3]):A; float w=ppow(.5+.5*sin(b*6.-lt*1.6),5.); c=h*(.22+.9*w)+h*.5*exp(-abs(fract(along*.12-lt*.5)-.5)*18.); }
  return c; }
/** As many whole copies of a composition as a lane holds, or one made small enough to fit: never one cut off at the end. */
vec4 fitCell(vec2 p,float L,float w){ w=max(w,.1); float n=max(1.,floor(L/w)), slot=L/n, k=clamp((slot-.3)/w,.05,1.); k=min(k,.94+.06*step(1.5,n)); float i=clamp(floor(p.x/max(slot,1e-3)),0.,n-1.); vec2 q=vec2((p.x-i*slot-(slot-w*k)*.5)/k,(p.y-.5)/k+.5); return vec4(q,k,step(0.,q.x)*step(q.x,w)*step(0.,q.y)*step(q.y,1.)); }
vec3 heroCol(int m){ return m==4||m==5?vec3(1.05,.95,.9):m==7?vec3(1.15,.82,.25):m==6?vec3(1.05,.60,.16):uTakeC[2]*1.05; }
vec3 takeover(vec2 p,float L,float b,float lt,float d,float dpx,bool near){
  int m=int(uTake.x+.5); vec3 c=ground(m,p,p.x,lt,d,b);
  if(m==8){ if(uTakeB.y<-.5){ float s=cos(b)>0.?0.:1., w=wordW(s)*.7+2.4, x=mod(p.x-lt*.9,w); vec4 k=crest(s,vec2(x,p.y),vec2(.75,.5),.86,dpx); c*=.55; c=mix(c,k.rgb*1.2,k.a); return mix(c,club(s,2)*1.25,words(s,vec2(x,p.y),1.4,.15,.7,dpx).x); }
    float s=uTakeB.y, w=wordW(s)*.8+2.2, x=mod(p.x+lt*2.2,w); vec4 k=crest(s,vec2(x,p.y),vec2(.65,.5),.9,dpx); c=mix(c,k.rgb*1.2,k.a); return mix(c,uTakeC[2]*1.3,words(s,vec2(x,p.y),1.3,.1,.8,dpx).x); }
  if(lt<0.) return c; vec4 q=fitCell(p,L,uTakeL.z); dpx*=q.z; bool solid=near&&q.z>.99&&uKinInfo.x<12.5; float under=box1(q.x,.2,uTakeL.z-.2); c*=1.-.62*under*q.w;
  if(solid){ float z=uTakeL.x/max(uKinInfo.z*1.3/.8,.01); z=min(z,.86); vec2 h=vec2((q.x-.5)/max(z,.01)*.8,(q.y-.08)/max(z,.01)*.8+.1); vec4 g=hero3d(h,uKinInfo.z*.65,1.3,lt,.05,heroCol(m),uTakeC[1],uTakeC[2]); c=mix(c,knee(g.rgb,1.35,.8),g.a*q.w); }
  else { vec2 k=kinetic(0,q.xy,.5+uTakeL.x*.5,.12,.76,lt,.04,0.,dpx)*q.w; c=mix(c,heroCol(m)*1.25,k.x); }
  float in_=q.w*step(q.x,mix(uTakeL.y,uTakeL.z,smoothstep(.15,.6,lt))); c=mix(c,(m==4||m==5?vec3(1.):uTakeC[1])*1.2,box1(q.x,uTakeL.y-.28,uTakeL.y-.2)*step(abs(q.y-.5),.4*smoothstep(.1,.4,lt))*q.w);
  c=mix(c,vec3(1.3),words(5.,q.xy,uTakeL.y,.50,.40,dpx).x*in_); return mix(c,mix(heroCol(m),vec3(1.),.35)*1.15,words(6.,q.xy,uTakeL.y,.09,.40,dpx).x*in_); }
vec3 counting(vec2 p,float L,float dpx){ float n=uMoodL.w, u=1.-fract(uGame.z), w=L/max(1.,floor(L/5.5)), x=mod(p.x,w)-w*.5; vec3 hot=mix(AMBER,vec3(1.4,.12,.04),sat((6.-n)/5.)); vec3 c=hot*(.05+.55*exp(-u*3.5))+hot*.8*exp(-abs(abs(x)-u*w*.5)*7.)*(1.-u); vec3 d=number(n,1.,vec2(x,p.y),0.,.5-.47*.9,.9,lodFor(128.,.9,dpx)); return mix(c+hot*d.y*.3,vec3(1.45),d.x); }

// ---- blades, high between the ribs ----
vec3 blade(vec2 q,float b,float i,float dpx){
  float W=${f(1.5 / 4.2)}, s=cos(b)>-.35?0.:1., m=s<.5?uMoodL.x:uMoodL.y; vec3 A=club(s,0),B=club(s,1); vec3 c=A*(.10+.55*q.y); float l=.06+sat(m)*(.45+.35*vnoise(vec2(i*3.+floor(q.x*9.),uTime*5.)));
  c=mix(c,mix(A*1.1,B*1.1,sat(q.y/.7)),step(q.y,l)*step(.2,fract(q.y*22.))*.85); float v=fract((q.y-abs(q.x-W*.5)*.8)*2.2-uTime*.28); c+=B*.32*smoothstep(.86,.9,v)*(1.-smoothstep(.95,1.,v)); vec4 k=crest(s,q,vec2(W*.5,.79),.30,dpx); c=mix(c,k.rgb*1.15,k.a);
  if(uTake.x>.5){ int t=int(uTake.x+.5); float d=abs(wrapA(b-uTakeB.x))*18., lt=uTake.y-d/max(uTake.w,1.)-.25; if(lt>0.){ vec3 T=t==8&&uTakeB.y<-.5?(cos(b)>0.?uClub[0]:uClub[3]):t==6?AMBER:t==4||t==5?vec3(1.,.05,.02):uTakeC[0]; float up=sat(uTake.z*2.), g=fract(q.y*2.-abs(q.x-W*.5)*2.4-lt*1.7); vec3 f_=T*(.35+.95*smoothstep(.45,.5,g)*(1.-smoothstep(.9,.96,g))); if(t==7) f_+=confetti(q*vec2(1.6,1.),lt,uTakeC[0],uTakeC[1]); if(t==2) f_=mix(f_,flames(vec2(q.x*4.+i,q.y),lt,T,uTakeC[1]),.6);
    if(t<=2){ vec3 n=number(float(t),1.,q,W*.5,.32,.36,0.); f_=mix(f_*.7,uTakeC[2]*1.4,n.x); } if(t==7||t==8){ float z=t==8&&uTakeB.y<-.5?(cos(b)>0.?0.:1.):uTakeB.y; vec4 e=crest(z,q,vec2(W*.5,.55),.34,dpx); f_=mix(f_,e.rgb*1.3,e.a); } c=mix(c,f_,step(q.y,lt*2.2)*up); c+=T*2.*exp(-abs(q.y-lt*2.2)*18.)*up; } }
  else if(uMoodL.w>-.5) c=mix(c*.3,vec3(1.4,.5,.12),number(uMoodL.w,1.,q,W*.5,.3,.34,0.).x); return c; }

// ---- the crown over the Keep: four faces, each the pictures, the score and the clock ----
vec3 crown(vec2 p,float b,float dpx,bool near){
  float A=uAspect(), i=floor(p.x/A); vec2 q=vec2(p.x-i*A,p.y); vec3 c; float bar=.235;
  if(uFeed>.5){ vec3 v=textureLod(tFeed,vec2(q.x/A,sat((q.y-bar*.6)/(1.-bar*.6))),0.).rgb; c=v*1.25/(1.+.45*max(v.r,max(v.g,v.b))); }
  else { float k=mod(floor(uTime/12.)+i,float(NSPON)); c=near?knee(spot(k,vec2((q.x-A*.5)*3.1,.5+(q.y-.62)*3.1),mod(uTime,12.),dpx/3.1,7.2),.8,2.2):lockupFlat(k,vec2((q.x-A*.5)*3.1,.5+(q.y-.62)*3.1),0.,7.2,dpx/3.1); }
  float lod=lodFor(128.,.24,dpx); if(q.y<bar&&uGame.z<0.){ float w=wordW(7.)*.12; c=mix(vec3(.008,.018,.032),AMBER*1.4,words(7.,q,A*.5-w*.5,.058,.12,dpx).x); } else if(q.y<bar){ float x=q.x/A; vec3 L=uClub[0]*1.05,R=uClub[3]*1.05; c=x<.36?L:x>.64?R:vec3(.008,.018,.032); c*=.85+.4*q.y/bar; vec2 w=words(2.,q,.07,.045,.15,dpx); c=mix(c,uClub[2]*1.2,w.x); float wa=wordW(3.)*.15; c=mix(c,uClub[5]*1.2,words(3.,q,A-.07-wa,.045,.15,dpx).x); c=mix(c,uClub[2]*1.35,number(uGame.x,1.,q,A*.295,.02,.21,lod).x); c=mix(c,uClub[5]*1.35,number(uGame.y,1.,q,A*.705,.02,.21,lod).x); c=mix(c,AMBER*1.5,clockAt(uGame.z,q,A*.5,.07,.155,lod).x); float w9=wordW(9.)*.062; c=mix(c,vec3(.5,.78,1.),words(9.,q,A*.5-w9*.5,.012,.062,dpx).x); }
  if(uTake.x>.5){ int t=int(uTake.x+.5); float lt=uTake.y, a=sat(lt*5.)*sat(uTake.z*2.); float hold=uFeed>.5&&t!=8&&t!=7?1.-smoothstep(1.9,2.3,lt):1.; float iris=step(length(vec2(q.x-A*.5,q.y-.5)),lt*4.); vec3 g;
    if(t==8){ float s=uTakeB.y<-.5?mod(i+floor(uTime/2.),2.):uTakeB.y; g=club(s,0)*(.35+.5*q.y); vec4 k=crest(s,q,vec2(A*.5,.60),.66,dpx); g=mix(g,k.rgb*1.25,k.a); float w=wordW(s), h=min(.2,(A-.2)/max(w,.1)); g=mix(g,club(s,2)*1.3,words(s,q,A*.5-w*h*.5,.05,h,dpx).x); }
    else { g=ground(t,vec2(q.x*1.6,q.y),q.x*3.,lt,length(vec2(q.x-A*.5,q.y-.5))*14.,b); g*=1.-.55*smoothstep(.62,.2,abs(q.y-.5)); float h=min(.52,(A*.78)/max(uKinInfo.z,.1)); vec2 k=kinetic(0,q,A*.5,.40,h,lt,.045,0.,dpx); g=mix(g,heroCol(t)*1.3,k.x); float w5=wordW(5.), h5=min(.17,A*.86/max(w5,.1)), w6=wordW(6.), h6=min(.15,A*.86/max(w6,.1)); g=mix(g,vec3(1.3),words(5.,q,A*.5-w5*h5*.5,.21,h5,dpx).x*sat(lt*3.-.8)); g=mix(g,AMBER*1.4,words(6.,q,A*.5-w6*h6*.5,.05,h6,dpx).x*sat(lt*3.-1.2)); }
    c=mix(c,g,a*hold*iris); }
  else if(uMoodL.w>-.5){ float h=.80; vec3 n=number(uMoodL.w,1.,q,A*.5,.16,h,0.); c=mix(c*.35,vec3(1.5,.62,.16),n.x*step(bar,q.y)); }
  float e=min(min(q.x,A-q.x),min(q.y,1.-q.y)); return mix(c,vec3(.7,.8,.9),step(e,.008)); }

/** Looking up from the floor: the Window as it stands, on a dial of lamps. */
vec3 oculus(vec2 q,float dpx){ vec2 d=q*2.-1.; float r=length(d), b=atan(d.x,d.y), rel=wrapA(b-uKeep.x)*dirOf(); vec3 c=vec3(.004,.010,.018); vec3 f_=uTake.x>.5?uTakeC[0]:AMBER; float in_=1.-smoothstep(CONE-.01,CONE+.01,abs(rel)); c+=f_*in_*(.25+.9*ppow(fract(r*3.-uTime*.7),3.))*smoothstep(.30,.36,r); float k=abs(fract(b/TAU*60.+.5)-.5), h=abs(fract(b/TAU*12.+.5)-.5); c+=vec3(.5,.75,.95)*step(k,.12)*box1(r,.90,.96)+vec3(1.2)*step(h,.05)*box1(r,.80,.96); c+=vec3(.2,.4,.6)*exp(-abs(r-.33)*60.); float w=exp(-abs(r-fract(uTime*.25))*24.); c+=f_*w*.35; if(uTake.x>.5) c=mix(c,uTakeC[0]*(.4+.9*step(.5,fract(r*4.-uTake.y*2.))),sat(uTake.z*2.)*step(r,uTake.y*1.6)); vec2 t=clockAt(uGame.z,q,.5,.44,.115,lodFor(128.,.115,dpx)); return mix(c,vec3(1.4),t.x*step(r,.33)*step(0.,uGame.z))*step(r,.985); }

void main(){
  float kind=vShow.z, L=vShow.w, b=mod(vAt.x+TAU*2.,TAU), dpx=max(vAt.y,4.); vec2 p=vShow.xy; int ki=int(kind+.5); bool near=uNear[ki]>.5; vec3 c;
  if(ki==4){ gl_FragColor=vec4(min(knee(oculus(p,dpx),1.2,1.),vec3(5.)),1.); return; } if(ki==3){ gl_FragColor=vec4(min(knee(blade(p,b,vAt.z,dpx),1.2,1.),vec3(5.)),1.); return; } if(ki==2){ gl_FragColor=vec4(min(knee(crown(p,b,dpx,near),1.3,1.),vec3(5.)),1.); return; }
  bool taking=uTake.x>.5; float d=abs(wrapA(b-uTakeB.x))*18., front=uTake.y*max(uTake.w,1.), lt=uTake.y-d/max(uTake.w,1.), grain=h21(floor(p*dpx)+.37); bool idle=!taking||d>front-3.||(uTake.z<.7&&grain>uTake.z/.7);
  c=idle?(ki==0?coping(p,b,dpx,near):fascia(p,b,dpx,near)):vec3(0.); if(uMoodL.w>-.5) c=counting(p,L,dpx);
  // A shot: every board holds its breath, and a light runs the coping from the thrower to the Window ahead of the ball.
  if(uShot.x>0.){ c*=1.-.72*uShot.x; float way=wrapA(uKeep.x-uShot.y), at=uShot.y+way*easeOut(uShot.z), x=wrapA(b-at)*18., back=-x*sign(way); vec3 C=club(uShot.w,0); c+=(C*1.6+.5)*uShot.x*exp(-abs(x)*1.4)+C*uShot.x*step(0.,back)*exp(-back*.35)*.9; }
  // The ball, or whoever has it, warms the pad they are close to.
  if(uBall.z>0.){ float x=wrapA(b-uBall.x)*18.; c+=(uGame.w<-.5?vec3(.8):club(uGame.w,0)+.12)*uBall.z*exp(-x*x*.22)*.75; }
  if(taking){ float r=smoothstep(front+2.,front-2.,d)*step(grain,sat(uTake.z/.7)); c=mix(c,takeover(p,L,b,lt,d,dpx,near),r); c+=vec3(1.5,1.4,1.25)*exp(-abs(d-front)*.8)*step(front,62.)*step(uTake.x,5.5); }
  if(ki==0) c=window_(c,b,p.y,18.,taking?.8:1.); else c=mix(c,window_(c,b,.5,21.5,1.),.35);
  gl_FragColor=vec4(min(knee(c,taking?1.35:1.15,taking?.9:1.2),vec3(5.)),1.); }`.replace("uAspect()", f((2 * Math.PI * LANES.crown.r) / LANES.crown.h / 4));

export const BOARD_VERTEX = /* glsl */`
attribute vec4 aCell; varying vec2 vU; varying vec4 vCell; varying vec3 vN; varying vec3 vP;
void main(){ vU=uv; vCell=aCell; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
/** Up close each texel is one lamp in a black louvre; as lamps fall under a pixel the mask gives way to the filtered picture, before it can beat against the screen. */
export const BOARD_FRAGMENT = /* glsl */`
uniform sampler2D tShow; uniform vec2 uSize; uniform float uBright; uniform float uFace;
varying vec2 vU; varying vec4 vCell; varying vec3 vN; varying vec3 vP;
float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec2 px=vU*uSize, gx=dFdx(vU), gy=dFdy(vU); float foot=max(length(gx*uSize),length(gy*uSize)); vec3 V=normalize(cameraPosition-vP); float cs=dot(normalize(vN),V); if(cs<=0.){ gl_FragColor=vec4(vec3(.022,.026,.030)*uFace,1.); return; }
  vec2 lo=(vCell.xy+.5)/uSize, hi=(vCell.xy+vCell.zw-.5)/uSize; vec3 far=textureGrad(tShow,clamp(vU,lo,hi),gx,gy).rgb, dot_=textureLod(tShow,clamp((floor(px)+.5)/uSize,lo,hi),0.).rgb; vec3 c=mix(far,dot_,1.-smoothstep(.3,.75,foot));
  vec2 f=fract(px)-.5; float bx=max(abs(f.x),abs(f.y)), pk=smoothstep(.40,.30,bx)*(.75+.5*smoothstep(.3,0.,length(f))); vec3 tri=vec3(smoothstep(.2,.05,abs(f.x+.16)),smoothstep(.2,.05,abs(f.x)),smoothstep(.2,.05,abs(f.x-.16)))*2.2; vec3 mask=mix(vec3(pk*1.75),tri*pk*1.2,1.-smoothstep(.03,.07,foot)); c*=mix(vec3(1.),mask+.02,1.-smoothstep(.12,.42,foot));
  vec2 cab=(px-vCell.xy)/64.; c*=1.+(h2(floor(cab)+3.1)-.5)*.03; float seam=smoothstep(0.,.012+fwidth(cab.x),abs(fract(cab.x+.5)-.5)); c*=mix(1.,seam,(1.-smoothstep(.3,1.1,foot))*.4);
  c*=mix(.42,1.,sqrt(cs))*mix(vec3(.88,.97,1.06),vec3(1.),cs); gl_FragColor=vec4(c*uBright+vec3(.022,.025,.029)*uFace,1.); }`;

/**
 * What the boards throw back into the room, by bearing: a strip 256 round and three deep. Row 0 is the coping close to,
 * row 1 the coping as it looks from a few metres off, row 2 the whole ring as the seats see it.
 */
export const GLOW_FRAGMENT = /* glsl */`
varying vec2 vUv; uniform sampler2D tShow; uniform vec2 uSize; uniform vec4 uCop[2]; uniform vec4 uFas[3]; uniform vec2 uEdge;
vec3 cop(float b){ b=mod(b,6.2831853); int k=b<3.14159265?0:1; float u=(b-float(k)*3.14159265-uEdge.x)/uEdge.y; if(u<0.||u>1.) return vec3(.35,.26,.04); vec4 c=uCop[k]; vec3 s=vec3(0.); for(int i=0;i<3;i++) s+=textureLod(tShow,(c.xy+vec2(clamp(u*c.z,8.,c.z-8.),c.w*(.2+.3*float(i))))/uSize,3.).rgb; return s/3.; }
vec3 fas(float b){ float u=mod(b,6.2831853)/6.2831853*3.; int k=int(min(u,2.999)); vec4 c=uFas[k]; return textureLod(tShow,(c.xy+vec2(clamp((u-float(k))*c.z,8.,c.z-8.),c.w*.5))/uSize,3.).rgb; }
void main(){ float b=vUv.x*6.2831853, row=floor(vUv.y*3.), w=row<.5?.05:row<1.5?.42:1.5; vec3 s=vec3(0.); float n=0.; for(int i=-14;i<=14;i++){ float x=float(i)/14., g=exp(-x*x*3.); vec3 v=cop(b+x*w); if(row>1.5) v=v*.5+fas(b+x*w)*.5; s+=v*g; n+=g; } gl_FragColor=vec4(s/n,1.); }`;
/** How a surface takes that light. `glow(bearing,row)`. */
export const GLOW_LOOKUP = /* glsl */`uniform sampler2D tGlow; uniform float uGlow; vec3 glow(float b,float row){ return textureLod(tGlow,vec2(fract(b/6.2831853),(row+.5)/3.),0.).rgb*uGlow; }`;
