import * as THREE from "three";
import type { BallState } from "../wire/types";
import { pitchToThree } from "./coordinates";
import { BALL_RADIUS_M } from "./constants";

// The old Ball also owns a reflective trail and imports athlete layers. This
// milestone needs only the resolved sphere, not a trajectory or a shader pass.
export class BallView {
	readonly group = new THREE.Group();
	readonly mesh: THREE.Mesh;

	constructor() {
		this.group.name = "ball";
		this.mesh = new THREE.Mesh(
			new THREE.SphereGeometry(BALL_RADIUS_M, 24, 16),
			new THREE.MeshStandardMaterial({
				color: "#fff6c9",
				roughness: 0.48,
				emissive: "#fff2b8",
				emissiveIntensity: 0.1,
			}),
		);
		this.mesh.name = "resolved-ball";
		this.group.add(this.mesh);
	}

	update(ball: BallState): void {
		// Copy the resolved transform even while hidden so a later snapshot can
		// reveal it without interpolation. Dead balls never get a local trajectory.
		this.group.position.set(...pitchToThree(ball.position));
		this.group.visible = ball.visible !== false && ball.dead !== true;
	}
}
