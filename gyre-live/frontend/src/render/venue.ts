import * as THREE from "three";
import { CINDER_RADIUS_M, COLLAR_RADIUS_M, PITCH_RADIUS_M, RING_RADIUS_M } from "./constants";

// The old Floor shader depends on the LED and mirror-rendering paths. A few
// local discs and rings provide the pitch boundary and zones without them.
export class PitchView {
	readonly group = new THREE.Group();

	constructor() {
		this.group.name = "pitch";
		const disc = (radius: number, height: number, color: string): void => {
			const geometry = new THREE.CircleGeometry(radius, 128);
			geometry.rotateX(-Math.PI / 2);
			const mesh = new THREE.Mesh(
				geometry,
				new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 }),
			);
			mesh.position.y = height;
			mesh.receiveShadow = true;
			this.group.add(mesh);
		};
		disc(PITCH_RADIUS_M, 0, "#243b3a");
		disc(CINDER_RADIUS_M, 0.002, "#31566a");
		disc(RING_RADIUS_M, 0.004, "#3c7180");
		disc(COLLAR_RADIUS_M, 0.006, "#704b3c");

		const line = (radius: number): void => {
			const geometry = new THREE.RingGeometry(radius - 0.025, radius + 0.025, 128);
			geometry.rotateX(-Math.PI / 2);
			const mesh = new THREE.Mesh(
				geometry,
				new THREE.MeshBasicMaterial({ color: "#b8c7c9", side: THREE.DoubleSide }),
			);
			mesh.position.y = 0.012;
			this.group.add(mesh);
		};
		line(COLLAR_RADIUS_M);
		line(RING_RADIUS_M);
		line(CINDER_RADIUS_M);
		line(PITCH_RADIUS_M);
	}
}
