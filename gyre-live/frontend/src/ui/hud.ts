import type { SnapshotConnectionState } from "../client/snapshotClient";
import type {
	CanonicalSessionCommand,
	MatchEvent,
	MatchSnapshot,
	PlayerAction,
} from "../wire/types";

export interface SessionHud {
	update(snapshot: MatchSnapshot): void;
	setConnection(state: SnapshotConnectionState): void;
	setError(message: string | null): void;
	bindControls(handler: (command: CanonicalSessionCommand) => void): void;
}

function button(label: string): HTMLButtonElement {
	const element = document.createElement("button");
	element.type = "button";
	element.textContent = label;
	return element;
}

function stat(label: string): { row: HTMLDivElement; value: HTMLElement } {
	const row = document.createElement("div");
	const term = document.createElement("dt");
	term.textContent = label;
	const value = document.createElement("dd");
	row.append(term, value);
	return { row, value };
}

function actionLabel(action: PlayerAction): string {
	switch (action.kind) {
		case "hold":
			return `hold (${action.duration_s.toFixed(2)}s)`;
		case "carry":
			return "carry";
		case "pass":
			return `pass to ${action.target_player_id}`;
		case "shot":
			return "shot";
	}
}

function latestCue(snapshot: MatchSnapshot): string {
	const event: MatchEvent | undefined = snapshot.events.at(-1);
	if (event !== undefined) {
		const action = event.action === null ? "" : ` / ${actionLabel(event.action)}`;
		const detail = event.detail === null ? "" : ` / ${event.detail}`;
		return `${event.kind}: ${event.player_id}${action}${detail}`;
	}
	const carrier = snapshot.players.find(
		(player) => player.id === snapshot.possession?.player_id,
	);
	const action = carrier?.active_action;
	return action === null || action === undefined
		? "No new resolved event"
		: `Committed action: ${actionLabel(action)}`;
}

/** Build the small, DOM-only session HUD; it has no simulation dependencies. */
export function createSessionHud(root: HTMLElement): SessionHud {
	root.replaceChildren();
	const panel = document.createElement("section");
	panel.className = "session-hud";
	panel.setAttribute("aria-label", "Live match session");

	const header = document.createElement("div");
	header.className = "session-hud__header";
	const title = document.createElement("h1");
	title.textContent = "Gyre Live";
	const connection = document.createElement("output");
	connection.className = "session-hud__connection";
	header.append(title, connection);

	const stats = document.createElement("dl");
	stats.className = "session-hud__stats";
	const tick = stat("Tick");
	const time = stat("Simulation time");
	const score = stat("Score");
	const possession = stat("Possession");
	const speed = stat("Speed");
	const cue = stat("Latest resolved cue");
	stats.append(tick.row, time.row, score.row, possession.row, speed.row, cue.row);

	const controls = document.createElement("div");
	controls.className = "session-hud__controls";
	const pauseButton = button("Pause");
	const resumeButton = button("Resume");
	const speedLabel = document.createElement("label");
	speedLabel.textContent = "Speed";
	const speedInput = document.createElement("input");
	speedInput.type = "number";
	speedInput.step = "0.1";
	speedInput.value = "1";
	speedInput.setAttribute("aria-label", "Backend speed multiplier");
	speedLabel.append(speedInput);
	const speedButton = button("Set speed");
	controls.append(pauseButton, resumeButton, speedLabel, speedButton);

	const error = document.createElement("p");
	error.className = "session-hud__error";
	error.setAttribute("role", "alert");
	error.hidden = true;
	panel.append(header, stats, controls, error);
	root.append(panel);

	let snapshot: MatchSnapshot | null = null;
	let lastSnapshotSpeed: number | null = null;
	let connectionState: SnapshotConnectionState = "connecting";
	let commandHandler: ((command: CanonicalSessionCommand) => void) | null = null;

	const connectionLabels: Record<SnapshotConnectionState, string> = {
		connecting: "Connecting...",
		open: "Connected",
		closed: "Disconnected",
		error: "Connection error",
	};

	function render(): void {
		connection.textContent = connectionLabels[connectionState];
		connection.dataset.state = connectionState;
		const ready = connectionState === "open" && snapshot !== null;
		pauseButton.disabled = !ready || snapshot?.status === "paused";
		resumeButton.disabled = !ready || snapshot?.status === "running";
		speedInput.disabled = !ready;
		speedButton.disabled = !ready;
		if (snapshot === null) {
			lastSnapshotSpeed = null;
			tick.value.textContent = "--";
			time.value.textContent = "--";
			score.value.textContent = "--";
			possession.value.textContent = "--";
			speed.value.textContent = "--";
			cue.value.textContent = "Waiting for the initial snapshot";
			return;
		}
		tick.value.textContent = String(snapshot.tick);
		time.value.textContent = `${snapshot.time_s.toFixed(2)} s`;
		score.value.textContent = `Home ${snapshot.score.home} - Away ${snapshot.score.away}`;
		possession.value.textContent =
			snapshot.possession === null
				? "None"
				: `${snapshot.possession.player_id} (${snapshot.possession.seconds_remaining.toFixed(2)}s / ${snapshot.possession.steps_remaining} steps)`;
		speed.value.textContent = `${snapshot.speed}x`;
		cue.value.textContent = latestCue(snapshot);
		// Only replace the input when the authoritative speed changes. In
		// particular, clicking Set speed blurs the input before the click event;
		// an unchanged snapshot must not erase the draft during that transition.
		if (document.activeElement !== speedInput && snapshot.speed !== lastSnapshotSpeed) {
			speedInput.value = String(snapshot.speed);
		}
		lastSnapshotSpeed = snapshot.speed;
	}

	pauseButton.addEventListener("click", () => commandHandler?.({ kind: "pause" }));
	resumeButton.addEventListener("click", () => commandHandler?.({ kind: "resume" }));
	speedButton.addEventListener("click", () => {
		const multiplier = Number(speedInput.value);
		if (!Number.isFinite(multiplier) || multiplier <= 0) {
			setError("Speed must be finite and greater than zero");
			return;
		}
		commandHandler?.({ kind: "speed", speed: multiplier });
	});

	function setError(message: string | null): void {
		error.textContent = message ?? "";
		error.hidden = message === null;
	}

	return {
		update(nextSnapshot) {
			snapshot = nextSnapshot;
			render();
		},
		setConnection(state) {
			connectionState = state;
			if (state === "open") {
				setError(null);
			}
			render();
		},
		setError,
		bindControls(handler) {
			commandHandler = handler;
		},
	};
}
