/** The ball of section 5: 180 mm, thirty-two bonded panels, the one light thing on a dark floor. */
import * as THREE from "three";
import { REFLECT_LAYER } from "../athlete/squad";

export class Ball {
	readonly group = new THREE.Group(); readonly mesh: THREE.Mesh; private readonly trail: THREE.Mesh; private readonly tp: Float32Array; private readonly ta: Float32Array; static readonly N = 16; /** How far the ultraviolet is up: it lengthens the trail and gives it colour. */ cosmic = 0; private readonly tu = { uCosmic: { value: 0 } };
	constructor() {
		const m = new THREE.MeshStandardMaterial({ color: "#fff6c9", roughness: 0.48, emissive: "#fff2b8", emissiveIntensity: 0.10 });
		// Panel seams: distance to the two nearest of the 32 face directions of a truncated icosahedron.
		const f = (1 + Math.sqrt(5)) / 2, dirs: THREE.Vector3[] = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { dirs.push(new THREE.Vector3(0, a, b * f), new THREE.Vector3(a, b * f, 0), new THREE.Vector3(b * f, 0, a)); for (const c of [-1, 1]) dirs.push(new THREE.Vector3(a, b, c)); dirs.push(new THREE.Vector3(0, a / f, b * f), new THREE.Vector3(a / f, b * f, 0), new THREE.Vector3(b * f, 0, a / f)); } dirs.forEach((d) => d.normalize());
		m.onBeforeCompile = (s) => { s.uniforms.uD = { value: dirs }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vO;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvO=position;");
			s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vO; vec3 gBall=vec3(0.); uniform vec3 uD[${dirs.length}];`).replace("#include <color_fragment>", /* glsl */`vec3 o=normalize(vO); float a=-1.,b=-1.; int ia=0; for(int i=0;i<${dirs.length};i++){ float d=dot(o,uD[i]); if(d>a){ b=a; a=d; ia=i; } else if(d>b) b=d; } float sm=smoothstep(.0,.028,a-b); diffuseColor.rgb*=mix(.30,1.,sm); if(ia%5==1||ia%5==3) diffuseColor.rgb*=vec3(.98,.62,.26); gBall=mix(vec3(.02,.25,.05),ia%5==1||ia%5==3?vec3(1.5,.25,.85):vec3(.75,1.5,.06),sm);`); };
		this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 32, 20), m); this.mesh.castShadow = true; this.mesh.layers.enable(REFLECT_LAYER); this.group.add(this.mesh);
		const g = new THREE.BufferGeometry(); this.tp = new Float32Array(Ball.N * 6); this.ta = new Float32Array(Ball.N * 2); g.setAttribute("position", new THREE.BufferAttribute(this.tp, 3)); g.setAttribute("a", new THREE.BufferAttribute(this.ta, 1)); const ix: number[] = []; for (let i = 0; i + 1 < Ball.N; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
		this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.tu, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: `attribute float a; varying float v; void main(){ v=a; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`, fragmentShader: `varying float v; uniform float uCosmic; void main(){ float u=clamp(v/.32,0.,1.); vec3 c=mix(mix(vec3(.25,.05,1.4),vec3(1.4,.10,1.),smoothstep(.0,.35,u)),vec3(.8,1.6,.10),smoothstep(.3,.85,u)); gl_FragColor=vec4(mix(vec3(1.,.86,.55)*v,c*v*5.,uCosmic),1.); }` })); this.trail.frustumCulled = false; this.group.add(this.trail);
	}
	/** `path` is where the ball has just been, newest first; `heat` fades the trail in with speed. */
	set(p: THREE.Vector3, spin: THREE.Quaternion, visible: boolean, path: THREE.Vector3[] | null, heat: number, eye: THREE.Vector3): void {
		this.tu.uCosmic.value = this.cosmic; this.mesh.visible = visible; this.mesh.position.copy(p); this.mesh.quaternion.copy(spin); this.trail.visible = visible && !!path && heat > 0.02; if (!this.trail.visible || !path) return;
		const d = new THREE.Vector3(), v = new THREE.Vector3(); for (let i = 0; i < Ball.N; i++) { const a = path[Math.min(i, path.length - 1)], b = path[Math.min(i + 1, path.length - 1)], f = 1 - i / (Ball.N - 1); d.subVectors(i + 1 < path.length ? a : path[path.length - 2], b); v.subVectors(eye, a); d.cross(v).normalize().multiplyScalar((0.08 + 0.03 * this.cosmic) * f); this.tp.set([a.x + d.x, a.y + d.y, a.z + d.z, a.x - d.x, a.y - d.y, a.z - d.z], i * 6); this.ta[i * 2] = this.ta[i * 2 + 1] = f * f * heat * 0.32; }
		this.trail.geometry.getAttribute("position").needsUpdate = true; this.trail.geometry.getAttribute("a").needsUpdate = true;
	}
}
