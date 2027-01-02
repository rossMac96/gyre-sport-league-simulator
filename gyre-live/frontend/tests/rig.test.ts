import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BONES, Rig, sampleClip } from "../src/athlete/rig";
import { loadAthleteAsset } from "./athleteAsset";

const asset = loadAthleteAsset();

function fromSkinning(data: Float32Array, offset: number): THREE.Matrix4 {
	return new THREE.Matrix4().set(
		data[offset]!, data[offset + 1]!, data[offset + 2]!, data[offset + 3]!,
		data[offset + 4]!, data[offset + 5]!, data[offset + 6]!, data[offset + 7]!,
		data[offset + 8]!, data[offset + 9]!, data[offset + 10]!, data[offset + 11]!,
		0, 0, 0, 1,
	);
}

function rowMajor(matrix: THREE.Matrix4): number[] {
	const e = matrix.elements;
	return [
		e[0]!, e[4]!, e[8]!, e[12]!,
		e[1]!, e[5]!, e[9]!, e[13]!,
		e[2]!, e[6]!, e[10]!, e[14]!,
	];
}

describe("baked rig skinning", () => {
	it("applies a shared-squad world transform to every bone matrix", () => {
		const rig = new Rig(asset, 0.4, 1.03);
		sampleClip(asset.clips.Walk_Loop!, 0.3, true, rig.q);
		rig.p[0] = 0.2;
		rig.p[1] = rig.hipHeight;
		rig.p[2] = -0.1;
		rig.fk();
		const local = new Float32Array(BONES * 12);
		const world = new Float32Array(BONES * 12);
		rig.write(local, 0);
		const position: [number, number, number] = [4, 2, -6];
		const yaw = 0.7;
		rig.write(world, 0, { position, yaw });

		const transform = new THREE.Matrix4().makeRotationY(yaw);
		transform.setPosition(...position);
		for (let bone = 0; bone < BONES; bone++) {
			const offset = bone * 12;
			const expected = rowMajor(transform.clone().multiply(fromSkinning(local, offset)));
			const actual = rowMajor(fromSkinning(world, offset));
			actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 5));
		}
	});
});
