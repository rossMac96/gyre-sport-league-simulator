// The viewer had session controls but no visible free-camera control help.
export interface CameraHelp {
	setStatus(message: string): void;
}

/** DOM-only control documentation; camera state remains in FreeCameraInput. */
export function createCameraHelp(root: HTMLElement): CameraHelp {
	const section = document.createElement("section");
	section.className = "camera-help";
	section.setAttribute("aria-label", "Free camera controls");

	const title = document.createElement("h2");
	title.textContent = "Free camera";
	const mouse = document.createElement("p");
	mouse.textContent = "Middle-drag: orbit · Shift + middle-drag: pan · Wheel: zoom";
	const keyboard = document.createElement("p");
	keyboard.textContent = "WASD: move · Q/E: lower/raise · F: focus resolved ball";
	const automatic = document.createElement("p");
	automatic.className = "camera-help__automatic";
	automatic.textContent = "C: automatic camera (sequence 5; no-op in this milestone)";
	const status = document.createElement("output");
	status.className = "camera-help__status";
	status.setAttribute("role", "status");
	status.textContent = "Free camera";
	section.append(title, mouse, keyboard, automatic, status);
	root.append(section);

	return {
		setStatus(message) {
			status.textContent = message;
		},
	};
}
