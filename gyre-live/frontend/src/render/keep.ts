import * as THREE from "three";
import type { KeepState } from "../wire/types";
import { pitchToThree } from "./coordinates";
import { KEEP_RADIUS_M, KEEP_WINDOW_HALF_WIDTH_M } from "./constants";

const TAU = Math.PI * 2;
const WINDOW_HALF_ANGLE = Math.asin(KEEP_WINDOW_HALF_WIDTH_M / KEEP_RADIUS_M);

// The old Keep geometry puts its Window on +z. With pitch +y mapped to -z,
// this is the same clockwise-from-twelve transform used by the old viewer.
export function keepHeadingToThree(headingDeg: number): number {
	return Math.PI - THREE.MathUtils.degToRad(headingDeg);
}

// The old Keep imports reflective athlete layers and floor noise. This local
// drum keeps a real opening and amber Window while using only Three primitives.
export class KeepView {
	readonly group = new THREE.Group();
	readonly drum = new THREE.Group();

	constructor() {
		this.group.name = "keep";
		this.drum.name = "keep-drum";
		this.group.add(this.drum);
		const body = new THREE.MeshStandardMaterial({
			color: "#3a4650",
			roughness: 0.55,
			metalness: 0.45,
			side: THREE.DoubleSide,
		});
		const trim = new THREE.MeshStandardMaterial({ color: "#c9d0d2", roughness: 0.32, metalness: 0.85 });
		const orange = new THREE.MeshStandardMaterial({ color: "#ef6a12", roughness: 0.5 });
		const add = (
			geometry: THREE.BufferGeometry,
			material: THREE.Material,
			parent: THREE.Object3D = this.drum,
		): THREE.Mesh => {
			const mesh = new THREE.Mesh(geometry, material);
			parent.add(mesh);
			return mesh;
		};

		const bottom = new THREE.CylinderGeometry(KEEP_RADIUS_M, KEEP_RADIUS_M, 0.3, 64);
		bottom.translate(0, 0.15, 0);
		add(bottom, body);
		const lowerWall = new THREE.CylinderGeometry(KEEP_RADIUS_M, KEEP_RADIUS_M, 0.9, 64, 1, true);
		lowerWall.translate(0, 0.75, 0);
		add(lowerWall, body);
		const upperWall = new THREE.CylinderGeometry(KEEP_RADIUS_M, KEEP_RADIUS_M, 0.2, 64, 1, true);
		upperWall.translate(0, 1.9, 0);
		add(upperWall, body);
		// Cylinder theta zero is +z; leave that sector open for the Window.
		const windowWall = new THREE.CylinderGeometry(
			KEEP_RADIUS_M,
			KEEP_RADIUS_M,
			0.6,
			64,
			1,
			true,
			WINDOW_HALF_ANGLE,
			TAU - 2 * WINDOW_HALF_ANGLE,
		);
		windowWall.translate(0, 1.5, 0);
		add(windowWall, body);
		const roof = new THREE.CylinderGeometry(KEEP_RADIUS_M, KEEP_RADIUS_M, 0.04, 64);
		roof.translate(0, 2.02, 0);
		add(roof, body);
		const base = new THREE.CylinderGeometry(1.1, 1.15, 0.06, 64);
		base.translate(0, 0.03, 0);
		add(base, trim, this.group);
		const rim = new THREE.TorusGeometry(KEEP_RADIUS_M + 0.004, 0.012, 8, 64);
		rim.rotateX(Math.PI / 2);
		rim.translate(0, 2.04, 0);
		add(rim, trim);

		const frameZ = KEEP_RADIUS_M * Math.cos(WINDOW_HALF_ANGLE);
		for (const side of [-1, 1] as const) {
			const bar = add(new THREE.BoxGeometry(0.035, 0.64, 0.035), orange);
			bar.position.set(side * KEEP_RADIUS_M * Math.sin(WINDOW_HALF_ANGLE), 1.5, frameZ);
			bar.rotation.y = -side * WINDOW_HALF_ANGLE;
		}
		for (const y of [1.18, 1.82]) {
			const bar = add(
				new THREE.BoxGeometry(2 * KEEP_RADIUS_M * Math.sin(WINDOW_HALF_ANGLE) + 0.04, 0.035, 0.035),
				orange,
			);
			bar.position.set(0, y, frameZ);
		}
		const curtain = new THREE.Mesh(
			new THREE.PlaneGeometry(2 * KEEP_RADIUS_M * Math.sin(WINDOW_HALF_ANGLE), 0.58),
			new THREE.MeshBasicMaterial({ color: "#ff9c48", side: THREE.DoubleSide }),
		);
		curtain.position.set(0, 1.5, 0.12);
		this.drum.add(curtain);
		const lamp = new THREE.PointLight("#ff9c48", 1.4, 4);
		lamp.position.set(0, 1.5, 0.8);
		this.drum.add(lamp);
	}

	update(keep: KeepState): void {
		this.group.position.set(...pitchToThree(keep.position));
		// Never advance heading from wall time or angular velocity: the snapshot
		// is the only resolved rotation source for this renderer.
		this.drum.rotation.y = keepHeadingToThree(keep.heading_deg);
	}
}
