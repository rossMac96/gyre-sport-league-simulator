import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FreeCameraInput } from "../src/camera/input";
import { FreeCamera } from "../src/camera/freeCamera";
import type { ThreeCoordinates } from "../src/render/coordinates";

class FakeSurface extends EventTarget {
	tabIndex = -1;
	style = { touchAction: "" };

	focus(): void {}
	setPointerCapture(_pointerId: number): void {}
	releasePointerCapture(_pointerId: number): void {}
	hasPointerCapture(_pointerId: number): boolean {
		return false;
	}
}

function fire(target: EventTarget, type: string, properties: Record<string, unknown> = {}): Event {
	const event = new Event(type, { cancelable: true });
	Object.assign(event, properties);
	target.dispatchEvent(event);
	return event;
}

function makeInput(getFocusTarget: () => ThreeCoordinates | null = () => [1, 2, -3]) {
	const surface = new FakeSurface();
	const keyboardTarget = new EventTarget();
	const camera = new THREE.PerspectiveCamera();
	const freeCamera = new FreeCamera(camera);
	const statuses: string[] = [];
	const input = new FreeCameraInput(surface as unknown as HTMLElement, freeCamera, {
		keyboardTarget,
		getFocusTarget,
		onStatus: (message) => statuses.push(message),
	});
	return { surface, keyboardTarget, freeCamera, statuses, input };
}

describe("FreeCameraInput", () => {
	it("orbits with middle-mouse drag and pans with Shift + middle-mouse drag", () => {
		const { surface, freeCamera, input } = makeInput();
		const initialYaw = freeCamera.yaw;
		fire(surface, "pointerdown", { button: 1, pointerId: 7, clientX: 10, clientY: 20 });
		fire(surface, "pointermove", {
			pointerId: 7,
			clientX: 30,
			clientY: 25,
			shiftKey: false,
		});
		expect(freeCamera.yaw).not.toBe(initialYaw);
		fire(surface, "pointerup", { pointerId: 7, clientX: 30, clientY: 25 });

		const beforePan = freeCamera.target.clone();
		fire(surface, "pointerdown", { button: 1, pointerId: 8, clientX: 10, clientY: 20 });
		fire(surface, "pointermove", {
			pointerId: 8,
			clientX: 25,
			clientY: 35,
			shiftKey: true,
		});
		expect(freeCamera.target.equals(beforePan)).toBe(false);
		fire(surface, "pointerup", { pointerId: 8, clientX: 25, clientY: 35 });
		input.dispose();
	});

	it("zooms with the wheel and selects free mode immediately", () => {
		const { surface, freeCamera, input } = makeInput();
		freeCamera.setMode("automatic");
		const initialDistance = freeCamera.distance;
		fire(surface, "wheel", { deltaY: -100, deltaMode: 0 });
		expect(freeCamera.mode).toBe("free");
		expect(freeCamera.distance).toBeLessThan(initialDistance);
		input.dispose();
	});

	it("handles WASD, Q/E elevation, F focus, and the C sequence 5 status", () => {
		let focusTarget: ThreeCoordinates | null = [1, 2, -3];
		const { keyboardTarget, freeCamera, statuses, input } = makeInput(() => focusTarget);
		const beforeMove = freeCamera.target.clone();
		fire(keyboardTarget, "keydown", { code: "KeyW" });
		expect(freeCamera.target.equals(beforeMove)).toBe(false);
		const beforeElevation = freeCamera.target.y;
		fire(keyboardTarget, "keydown", { code: "KeyE" });
		expect(freeCamera.target.y).toBe(beforeElevation + 0.75);

		focusTarget = [4, 5, -6];
		fire(keyboardTarget, "keydown", { code: "KeyF" });
		expect(freeCamera.target.toArray()).toEqual([4, 5, -6]);
		expect(statuses.at(-1)).toBe("Focused resolved ball");
		fire(keyboardTarget, "keydown", { code: "KeyC" });
		expect(statuses.at(-1)).toContain("sequence 5");
		expect(freeCamera.mode).toBe("free");
		input.dispose();
	});

	it("reports F before a resolved focus position is available", () => {
		const { keyboardTarget, freeCamera, statuses, input } = makeInput(() => null);
		freeCamera.setMode("automatic");
		fire(keyboardTarget, "keydown", { code: "KeyF" });
		expect(freeCamera.mode).toBe("free");
		expect(statuses.at(-1)).toBe("No resolved ball position yet");
		input.dispose();
	});
});
