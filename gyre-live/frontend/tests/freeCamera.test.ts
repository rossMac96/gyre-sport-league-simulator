import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FreeCamera } from "../src/camera/freeCamera";

function makeFreeCamera(): {
	camera: THREE.PerspectiveCamera;
	freeCamera: FreeCamera;
} {
	const camera = new THREE.PerspectiveCamera();
	return { camera, freeCamera: new FreeCamera(camera) };
}

describe("FreeCamera", () => {
	it("starts in free mode with a target, orbit, and distance", () => {
		const { camera, freeCamera } = makeFreeCamera();
		expect(freeCamera.mode).toBe("free");
		expect(freeCamera.target.toArray()).toEqual([0, 0, 0]);
		expect(freeCamera.distance).toBe(38);
		const offset = camera.position.clone().sub(freeCamera.target);
		expect(offset.length()).toBeCloseTo(freeCamera.distance);
	});

	it("changes orbit, pans the target, and dollies within distance limits", () => {
		const { freeCamera } = makeFreeCamera();
		const initialYaw = freeCamera.yaw;
		const initialPitch = freeCamera.pitch;
		freeCamera.orbit(0.2, -0.1);
		expect(freeCamera.yaw).not.toBe(initialYaw);
		expect(freeCamera.pitch).not.toBe(initialPitch);

		const beforePan = freeCamera.target.clone();
		freeCamera.pan(1, 0.5);
		expect(freeCamera.target.equals(beforePan)).toBe(false);
		const distance = freeCamera.distance;
		freeCamera.dolly(-1000);
		expect(freeCamera.distance).toBeLessThan(distance);
		freeCamera.dolly(1000);
		expect(freeCamera.distance).toBe(90);
	});

	it("moves and elevates the viewed area and focuses a resolved position", () => {
		const { freeCamera } = makeFreeCamera();
		const beforeMove = freeCamera.target.clone();
		freeCamera.move(2, 1);
		expect(freeCamera.target.equals(beforeMove)).toBe(false);
		const beforeElevation = freeCamera.target.y;
		freeCamera.elevate(3);
		expect(freeCamera.target.y).toBe(beforeElevation + 3);
		freeCamera.focus([4, 5, -6]);
		expect(freeCamera.target.toArray()).toEqual([4, 5, -6]);
		expect(freeCamera.distance).toBe(38);
	});

	it("lets manual input take free mode away from automatic mode", () => {
		const { camera, freeCamera } = makeFreeCamera();
		freeCamera.setMode("automatic");
		const automaticPosition = camera.position.clone();
		freeCamera.apply();
		expect(camera.position.equals(automaticPosition)).toBe(true);

		const initialYaw = freeCamera.yaw;
		freeCamera.orbit(0.1, 0);
		expect(freeCamera.mode).toBe("free");
		expect(freeCamera.yaw).not.toBe(initialYaw);
	});
});
