import * as THREE from "three";
import type { ThreeCoordinates } from "../render/coordinates";

// The viewer previously had only a fixed Stage camera. This module owns the
// presentation-only free-camera state; it does not observe snapshots or the
// backend random stream. Sequence 5 can own an automatic component separately.
export type CameraMode = "free" | "automatic";

export interface FreeCameraOptions {
	initialTarget?: ThreeCoordinates;
	initialYaw?: number;
	initialPitch?: number;
	initialDistance?: number;
	minDistance?: number;
	maxDistance?: number;
	minPitch?: number;
	maxPitch?: number;
}

const DEFAULT_YAW = 0.45;
const DEFAULT_PITCH = 0.65;
const DEFAULT_DISTANCE = 38;
const DEFAULT_MIN_DISTANCE = 3;
const DEFAULT_MAX_DISTANCE = 90;
const DEFAULT_MIN_PITCH = 0.12;
const DEFAULT_MAX_PITCH = 1.45;

function clamp(value: number, minimum: number, maximum: number): number {
	return Math.min(maximum, Math.max(minimum, value));
}

/** A target/orbit/distance camera pose that can be applied to a Three camera. */
export class FreeCamera {
	readonly target = new THREE.Vector3();
	private yawValue: number;
	private pitchValue: number;
	private distanceValue: number;
	private modeValue: CameraMode = "free";
	private readonly minDistance: number;
	private readonly maxDistance: number;
	private readonly minPitch: number;
	private readonly maxPitch: number;

	constructor(
		private readonly camera: THREE.PerspectiveCamera,
		options: FreeCameraOptions = {},
	) {
		this.target.set(...(options.initialTarget ?? [0, 0, 0]));
		this.yawValue = options.initialYaw ?? DEFAULT_YAW;
		this.minPitch = options.minPitch ?? DEFAULT_MIN_PITCH;
		this.maxPitch = options.maxPitch ?? DEFAULT_MAX_PITCH;
		this.pitchValue = clamp(
			options.initialPitch ?? DEFAULT_PITCH,
			this.minPitch,
			this.maxPitch,
		);
		this.minDistance = options.minDistance ?? DEFAULT_MIN_DISTANCE;
		this.maxDistance = options.maxDistance ?? DEFAULT_MAX_DISTANCE;
		this.distanceValue = clamp(
			options.initialDistance ?? DEFAULT_DISTANCE,
			this.minDistance,
			this.maxDistance,
		);
		this.apply();
	}

	get yaw(): number {
		return this.yawValue;
	}

	get pitch(): number {
		return this.pitchValue;
	}

	get distance(): number {
		return this.distanceValue;
	}

	get mode(): CameraMode {
		return this.modeValue;
	}

	/** Select the mode boundary used by a future automatic camera component. */
	setMode(mode: CameraMode): void {
		this.modeValue = mode;
		if (mode === "free") {
			this.apply();
		}
	}

	/** Manual input always takes control before changing the pose. */
	selectFree(): void {
		this.modeValue = "free";
		this.apply();
	}

	private beginManualInput(): void {
		this.modeValue = "free";
	}

	/** Apply only the free pose; an automatic component must own automatic mode. */
	apply(): void {
		if (this.modeValue !== "free") {
			return;
		}
		const horizontalDistance = Math.cos(this.pitchValue) * this.distanceValue;
		this.camera.position.set(
			this.target.x + Math.sin(this.yawValue) * horizontalDistance,
			this.target.y + Math.sin(this.pitchValue) * this.distanceValue,
			this.target.z + Math.cos(this.yawValue) * horizontalDistance,
		);
		this.camera.lookAt(this.target);
	}

	orbit(deltaYaw: number, deltaPitch: number): void {
		this.beginManualInput();
		this.yawValue = THREE.MathUtils.euclideanModulo(
			this.yawValue + deltaYaw,
			Math.PI * 2,
		);
		this.pitchValue = clamp(
			this.pitchValue + deltaPitch,
			this.minPitch,
			this.maxPitch,
		);
		this.apply();
	}

	/** Pan in the camera's screen plane without changing orbit or distance. */
	pan(rightAmount: number, upAmount: number): void {
		this.beginManualInput();
		const forward = new THREE.Vector3(
			-Math.sin(this.yawValue) * Math.cos(this.pitchValue),
			-Math.sin(this.pitchValue),
			-Math.cos(this.yawValue) * Math.cos(this.pitchValue),
		).normalize();
		const right = new THREE.Vector3(
			Math.cos(this.yawValue),
			0,
			-Math.sin(this.yawValue),
		);
		const up = new THREE.Vector3().crossVectors(right, forward).normalize();
		this.target.addScaledVector(right, rightAmount).addScaledVector(up, upAmount);
		this.apply();
	}

	/** Move the viewed area on the floor, relative to the current orbit. */
	move(forwardAmount: number, rightAmount: number): void {
		this.beginManualInput();
		const forward = new THREE.Vector3(
			-Math.sin(this.yawValue),
			0,
			-Math.cos(this.yawValue),
		);
		const right = new THREE.Vector3(
			Math.cos(this.yawValue),
			0,
			-Math.sin(this.yawValue),
		);
		this.target.addScaledVector(forward, forwardAmount).addScaledVector(right, rightAmount);
		this.apply();
	}

	/** Q/E translate the viewed area down/up without changing its orientation. */
	elevate(amount: number): void {
		this.beginManualInput();
		this.target.y += amount;
		this.apply();
	}

	/** Positive amounts dolly out; negative amounts dolly in. */
	dolly(amount: number): void {
		this.beginManualInput();
		this.distanceValue = clamp(
			this.distanceValue + amount,
			this.minDistance,
			this.maxDistance,
		);
		this.apply();
	}

	/** F focuses the latest resolved position while preserving orbit and distance. */
	focus(position: ThreeCoordinates): void {
		this.beginManualInput();
		this.target.set(...position);
		this.apply();
	}
}
