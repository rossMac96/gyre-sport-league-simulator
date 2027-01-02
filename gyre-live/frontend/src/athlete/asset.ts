/** Reader for the baked athlete (tools/bake_athlete.py): meshes, joints and clips out of one binary. */
import * as THREE from "three";
import { carry } from "./carriage";

export interface RawMesh {
	verts: number;
	pos: Float32Array; delta: Float32Array; ref: Float32Array;
	nm: Int8Array; nf: Int8Array; si: Uint8Array; sw: Uint8Array; region: Uint8Array; index: Uint16Array;
}
export interface Clip { dur: number; frames: number; data: Float32Array }
export interface AthleteAsset {
	bones: string[]; parent: number[];
	jointsM: number[][]; jointsF: number[][];
	meshes: Record<string, RawMesh>; clips: Record<string, Clip>;
	/** Eye centres in the reference body, left then right. */
	eyes: [THREE.Vector3, THREE.Vector3];
}

export const parseAsset = (buf: ArrayBuffer): AthleteAsset => {
	const n = new DataView(buf).getUint32(0, true);
	const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
	const base = 4 + n;
	const f32 = ([o, c]: [number, number]) => new Float32Array(buf, base + o, c);
	const meshes: Record<string, RawMesh> = {};
	for (const [k, m] of Object.entries<any>(head.meshes)) meshes[k] = {
		verts: m.verts, pos: f32(m.pos), delta: f32(m.delta), ref: f32(m.ref),
		nm: new Int8Array(buf, base + m.nm[0]!, m.nm[1]!), nf: new Int8Array(buf, base + m.nf[0]!, m.nf[1]!),
		si: new Uint8Array(buf, base + m.si[0]!, m.si[1]!), sw: new Uint8Array(buf, base + m.sw[0]!, m.sw[1]!),
		region: new Uint8Array(buf, base + m.region[0]!, m.region[1]!), index: new Uint16Array(buf, base + m.index[0]!, m.index[1]!),
	};
	const clips: Record<string, Clip> = {};
	for (const [k, c] of Object.entries<any>(head.clips)) clips[k] = carry(k, { dur: c.dur, frames: c.frames, data: f32(c.data) });
	const a = meshes.athlete!, eyes: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()], cnt = [0, 0];
	for (let i = 0; i < a.verts; i++) if (a.region[i]! === 4) {
		const s = a.pos[i * 3]! > 0 ? 0 : 1;
		eyes[s]!.add(new THREE.Vector3(a.pos[i * 3]!, a.pos[i * 3 + 1]!, a.pos[i * 3 + 2]!)); cnt[s] = cnt[s]! + 1;
	}
	eyes[0]!.divideScalar(cnt[0]!); eyes[1]!.divideScalar(cnt[1]!);
	return { bones: head.bones, parent: head.parent, jointsM: head.jointsM, jointsF: head.jointsF, meshes, clips, eyes };
};

export const loadAsset = async (url: string): Promise<AthleteAsset> => {
	const r = await fetch(url);
	if (!r.ok) throw new Error(`Could not load the athlete model (${r.status}).`);
	return parseAsset(await r.arrayBuffer());
};
