import { serializeSessionCommand } from "../session/commands";
import { parseSocketMessage } from "../wire/parse";
import type { CanonicalSessionCommand, MatchSnapshot } from "../wire/types";

export type SnapshotConnectionState = "connecting" | "open" | "closed" | "error";

// The structural type keeps transport tests independent of a browser WebSocket
// implementation while remaining compatible with the DOM WebSocket object.
export interface WebSocketLike {
	readonly readyState: number;
	onopen: ((event: Event) => void) | null;
	onmessage: ((event: MessageEvent) => void) | null;
	onerror: ((event: Event) => void) | null;
	onclose: ((event: CloseEvent) => void) | null;
	send(data: string): void;
	close(): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface SnapshotClientOptions {
	url: string;
	onSnapshot: (snapshot: MatchSnapshot) => void;
	onConnectionChange?: (state: SnapshotConnectionState) => void;
	onError?: (message: string) => void;
	socketFactory?: WebSocketFactory;
}

const SOCKET_OPEN = 1;

function defaultSocketFactory(url: string): WebSocketLike {
	return new WebSocket(url);
}

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

/**
 * A thin observation client for the backend's resolved snapshot stream.
 * It owns no match clock, RNG, or prediction: every displayed value comes from
 * a validated snapshot. WebSocket delivery is ordered; the tick guard also
 * prevents an out-of-order stale delivery from moving the HUD backwards.
 * Equal-tick snapshots remain valid because pause/resume/speed commands receive
 * same-tick acknowledgements from the backend.
 */
export class SnapshotClient {
	private readonly options: SnapshotClientOptions;
	private socket: WebSocketLike | null = null;
	private started = false;
	private closed = false;
	private state: SnapshotConnectionState = "closed";
	private latestTick: number | null = null;

	constructor(options: SnapshotClientOptions) {
		this.options = options;
	}

	connect(): void {
		if (this.started) {
			return;
		}
		this.started = true;
		this.setState("connecting");

		let socket: WebSocketLike;
		try {
			socket = (this.options.socketFactory ?? defaultSocketFactory)(this.options.url);
		} catch (error) {
			this.setState("error");
			this.reportError(errorMessage(error, "Could not open the WebSocket connection"));
			return;
		}
		this.socket = socket;

		socket.onopen = () => {
			if (this.isCurrent(socket)) {
				this.setState("open");
			}
		};
		socket.onmessage = (event) => {
			if (!this.isCurrent(socket)) {
				return;
			}
			const result = parseSocketMessage(event.data);
			if (!result.ok) {
				this.reportError(result.error);
				return;
			}
			if (result.kind === "error") {
				// Service errors are transport feedback, never match observations.
				this.reportError(result.error.message);
				return;
			}
			if (this.latestTick !== null && result.snapshot.tick < this.latestTick) {
				return;
			}
			this.latestTick = result.snapshot.tick;
			this.options.onSnapshot(result.snapshot);
		};
		socket.onerror = () => {
			if (!this.isCurrent(socket)) {
				return;
			}
			this.setState("error");
			this.reportError("WebSocket connection error");
		};
		socket.onclose = () => {
			if (this.socket !== socket) {
				return;
			}
			this.socket = null;
			if (!this.closed && this.state !== "error") {
				this.setState("closed");
			}
		};
	}

	/** Send one canonical command, returning false when it cannot be sent. */
	sendCommand(command: CanonicalSessionCommand): boolean {
		let message: string;
		try {
			message = serializeSessionCommand(command);
		} catch (error) {
			this.reportError(errorMessage(error, "Invalid session command"));
			return false;
		}

		const socket = this.socket;
		if (this.closed || socket === null || socket.readyState !== SOCKET_OPEN) {
			return false;
		}
		try {
			socket.send(message);
			return true;
		} catch (error) {
			this.setState("error");
			this.reportError(errorMessage(error, "Could not send the session command"));
			return false;
		}
	}

	close(): void {
		if (this.closed) {
			return;
		}
		this.closed = true;
		const socket = this.socket;
		this.socket = null;
		this.setState("closed");
		try {
			socket?.close();
		} catch (error) {
			this.reportError(errorMessage(error, "Could not close the WebSocket connection"));
		}
	}

	private isCurrent(socket: WebSocketLike): boolean {
		return this.socket === socket && !this.closed;
	}

	private setState(state: SnapshotConnectionState): void {
		if (this.state === state) {
			return;
		}
		this.state = state;
		this.options.onConnectionChange?.(state);
	}

	private reportError(message: string): void {
		this.options.onError?.(message);
	}
}
