import type { ThreeCoordinates } from "../render/coordinates";
import type { FreeCamera } from "./freeCamera";

// DOM events are adapted here, away from the snapshot client. The input layer
// never reads match state itself: the caller supplies only the latest resolved
// focus position when F is pressed.
export interface FreeCameraInputOptions {
	keyboardTarget?: EventTarget;
	getFocusTarget?: () => ThreeCoordinates | null;
	onChange?: () => void;
	onStatus?: (message: string) => void;
}

interface DragState {
	pointerId: number;
	x: number;
	y: number;
}

function isTypingTarget(target: EventTarget | null): boolean {
	if (target === null) {
		return false;
	}
	const element = target as EventTarget & {
		tagName?: string;
		isContentEditable?: boolean;
	};
	const tagName = element.tagName?.toUpperCase();
	return (
		element.isContentEditable === true ||
		tagName === "INPUT" ||
		tagName === "TEXTAREA" ||
		tagName === "SELECT"
	);
}

/** Approved mouse and keyboard controls for the presentation-only free camera. */
export class FreeCameraInput {
	private drag: DragState | null = null;
	private readonly cleanups: Array<() => void> = [];
	private readonly keyboardTarget: EventTarget;
	private readonly options: FreeCameraInputOptions;

	constructor(
		private readonly element: HTMLElement,
		private readonly camera: FreeCamera,
		options: FreeCameraInputOptions = {},
	) {
		this.options = options;
		this.keyboardTarget = options.keyboardTarget ?? window;
		this.element.tabIndex = 0;
		this.element.style.touchAction = "none";

		this.listen(this.element, "pointerdown", this.onPointerDown);
		this.listen(this.element, "pointermove", this.onPointerMove);
		this.listen(this.element, "pointerup", this.onPointerUp);
		this.listen(this.element, "pointercancel", this.onPointerUp);
		this.listen(this.element, "lostpointercapture", this.onLostPointerCapture);
		this.listen(this.element, "wheel", this.onWheel, { passive: false });
		this.listen(this.keyboardTarget, "keydown", this.onKeyDown);
	}

	private listen(
		target: EventTarget,
		type: string,
		listener: (event: Event) => void,
		options?: AddEventListenerOptions,
	): void {
		target.addEventListener(type, listener, options);
		this.cleanups.push(() => target.removeEventListener(type, listener, options));
	}

	private changed(status = "Free camera"): void {
		this.options.onChange?.();
		this.options.onStatus?.(status);
	}

	private onPointerDown = (event: Event): void => {
		const pointer = event as PointerEvent;
		if (pointer.button !== 1) {
			return;
		}
		event.preventDefault();
		this.element.focus();
		// Select free mode on the press itself, before the first drag delta.
		this.camera.selectFree();
		this.drag = { pointerId: pointer.pointerId, x: pointer.clientX, y: pointer.clientY };
		this.element.setPointerCapture?.(pointer.pointerId);
		this.changed();
	};

	private onPointerMove = (event: Event): void => {
		const pointer = event as PointerEvent;
		const drag = this.drag;
		if (drag === null || drag.pointerId !== pointer.pointerId) {
			return;
		}
		event.preventDefault();
		const deltaX = pointer.clientX - drag.x;
		const deltaY = pointer.clientY - drag.y;
		drag.x = pointer.clientX;
		drag.y = pointer.clientY;
		if (pointer.shiftKey) {
			const scale = this.camera.distance * 0.0015;
			this.camera.pan(-deltaX * scale, deltaY * scale);
		} else {
			this.camera.orbit(deltaX * 0.005, deltaY * 0.005);
		}
		this.changed();
	};

	private onPointerUp = (event: Event): void => {
		const pointer = event as PointerEvent;
		if (this.drag?.pointerId !== pointer.pointerId) {
			return;
		}
		event.preventDefault();
		if (this.element.hasPointerCapture?.(pointer.pointerId)) {
			this.element.releasePointerCapture(pointer.pointerId);
		}
		this.drag = null;
	};

	private onLostPointerCapture = (event: Event): void => {
		const pointer = event as PointerEvent;
		if (this.drag?.pointerId === pointer.pointerId) {
			this.drag = null;
		}
	};

	private onWheel = (event: Event): void => {
		const wheel = event as WheelEvent;
		event.preventDefault();
		const unit = wheel.deltaMode === 1 ? 16 : wheel.deltaMode === 2 ? 100 : 1;
		this.camera.dolly(wheel.deltaY * unit * 0.02);
		this.changed();
	};

	private onKeyDown = (event: Event): void => {
		const keyboard = event as KeyboardEvent;
		if (
			isTypingTarget(keyboard.target) ||
			keyboard.ctrlKey ||
			keyboard.metaKey ||
			keyboard.altKey
		) {
			return;
		}
		const step = keyboard.shiftKey ? 1.5 : 0.75;
		switch (keyboard.code) {
			case "KeyW":
				this.camera.move(step, 0);
				break;
			case "KeyS":
				this.camera.move(-step, 0);
				break;
			case "KeyA":
				this.camera.move(0, -step);
				break;
			case "KeyD":
				this.camera.move(0, step);
				break;
			case "KeyQ":
				this.camera.elevate(-step);
				break;
			case "KeyE":
				this.camera.elevate(step);
				break;
			case "KeyF":
				event.preventDefault();
				this.focusResolvedBall();
				return;
			case "KeyC":
				// Sequence 5 owns automatic camera selection. C is deliberately a
				// status/no-op in this chunk, not a hidden follow-mode placeholder.
				event.preventDefault();
				this.options.onStatus?.(
					"Automatic camera is reserved for sequence 5; C is a no-op in this milestone.",
				);
				return;
			default:
				return;
		}
		event.preventDefault();
		this.changed();
	};

	private focusResolvedBall(): void {
		// F is manual input even when no snapshot has arrived yet.
		this.camera.selectFree();
		const target = this.options.getFocusTarget?.();
		if (target === null || target === undefined) {
			this.changed("No resolved ball position yet");
			return;
		}
		this.camera.focus(target);
		this.changed("Focused resolved ball");
	}

	dispose(): void {
		this.drag = null;
		for (const cleanup of this.cleanups) {
			cleanup();
		}
		this.cleanups.length = 0;
	}
}
