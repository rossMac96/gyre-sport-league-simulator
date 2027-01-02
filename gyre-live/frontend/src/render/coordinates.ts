import type { Vec2, Vec3 } from "../wire/types";

// The browser previously had no shared conversion between the backend's
// height-on-z pitch coordinates and Three.js's height-on-y coordinates.
export type ThreeCoordinates = readonly [x: number, y: number, z: number];

/** Convert pitch (x, y, z) to Three.js (x, z, -y). */
export function pitchToThree(position: Vec2 | Vec3, height = 0): ThreeCoordinates {
	const z = "z" in position ? position.z : height;
	return [position.x, z, -position.y];
}
