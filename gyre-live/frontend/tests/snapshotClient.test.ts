import { describe, expect, it } from "vitest";
import {
	SnapshotClient,
	type SnapshotConnectionState,
	type WebSocketLike,
} from "../src/client/snapshotClient";
import type { MatchSnapshot, SessionStatus } from "../src/wire/types";

class MockSocket implements WebSocketLike {
	readyState = 0;
	onopen: ((event: Event) => void) | null = null;
	onmessage: ((event: MessageEvent) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	onclose: ((event: CloseEvent) => void) | null = null;
	readonly sent: string[] = [];

	send(data: string): void {
		this.sent.push(data);
	}

	close(): void {
		this.readyState = 3;
	}

	open(): void {
		this.readyState = 1;
		this.onopen?.({} as Event);
	}

	receive(value: unknown): void {
		const data = typeof value === "string" ? value : JSON.stringify(value);
		this.onmessage?.({ data } as MessageEvent);
	}

	fail(): void {
		this.onerror?.({} as Event);
	}

	disconnect(): void {
		this.readyState = 3;
		this.onclose?.({} as CloseEvent);
	}
}

function makeSnapshot(
	tick: number,
	status: SessionStatus = "running",
	speed = 1,
): MatchSnapshot {
	return {
		tick,
		time_s: tick * 0.02,
		status,
		speed,
		players: [],
		ball: {
			position: { x: 0, y: 0, z: 1 },
			velocity: { x: 0, y: 0, z: 0 },
			state: "loose",
			carrier_id: null,
			dead: false,
			visible: true,
			last_touch_player_id: null,
			flight_kind: "loose",
		},
		keep: {
			position: { x: 0, y: 0 },
			heading_deg: tick * 6,
			window_half_angle_deg: 12,
			angular_velocity_deg_s: 6,
		},
		score: { home: 0, away: 0 },
		possession: null,
		events: [],
	};
}

interface Harness {
	client: SnapshotClient;
	socket: MockSocket;
	snapshots: MatchSnapshot[];
	errors: string[];
	states: SnapshotConnectionState[];
}

function harness(): Harness {
	const sockets: MockSocket[] = [];
	const snapshots: MatchSnapshot[] = [];
	const errors: string[] = [];
	const states: SnapshotConnectionState[] = [];
	const client = new SnapshotClient({
		url: "ws://backend.test/ws",
		socketFactory: () => {
			const socket = new MockSocket();
			sockets.push(socket);
			return socket;
		},
		onSnapshot: (snapshot) => snapshots.push(snapshot),
		onError: (message) => errors.push(message),
		onConnectionChange: (state) => states.push(state),
	});
	client.connect();
	const socket = sockets[0];
	if (socket === undefined) {
		throw new Error("mock socket was not created");
	}
	return { client, socket, snapshots, errors, states };
}

describe("SnapshotClient", () => {
	it("delivers the initial and subsequent resolved snapshots in order", () => {
		const { socket, snapshots, states } = harness();
		socket.open();
		socket.receive(makeSnapshot(0));
		socket.receive(makeSnapshot(1));
		socket.receive(makeSnapshot(2));

		expect(snapshots.map((snapshot) => snapshot.tick)).toEqual([0, 1, 2]);
		expect(states).toEqual(["connecting", "open"]);
	});

	it("does not let an older tick move the displayed sequence backwards", () => {
		const { socket, snapshots } = harness();
		socket.open();
		socket.receive(makeSnapshot(2));
		socket.receive(makeSnapshot(1));
		// Same-tick acknowledgements carry session status and speed changes.
		socket.receive(makeSnapshot(2, "paused", 2));

		expect(snapshots.map((snapshot) => snapshot.tick)).toEqual([2, 2]);
		expect(snapshots[1]?.status).toBe("paused");
		expect(snapshots[1]?.speed).toBe(2);
	});

	it("reports malformed messages and service errors without emitting snapshots", () => {
		const { socket, snapshots, errors, states } = harness();
		socket.open();
		socket.receive("{not json");
		socket.receive({ kind: "error", message: "Invalid session command" });

		expect(snapshots).toHaveLength(0);
		expect(errors).toEqual([
			"WebSocket message is not valid JSON",
			"Invalid session command",
		]);
		expect(states).toEqual(["connecting", "open"]);
	});

	it("sends canonical pause, resume, and speed commands over an open socket", () => {
		const { client, socket } = harness();
		socket.open();

		expect(client.sendCommand({ kind: "pause" })).toBe(true);
		expect(client.sendCommand({ kind: "resume" })).toBe(true);
		expect(client.sendCommand({ kind: "speed", speed: 2 })).toBe(true);
		expect(socket.sent).toEqual([
			'{"kind":"pause"}',
			'{"kind":"resume"}',
			'{"kind":"speed","speed":2}',
		]);
	});

	it("does not send commands before the socket opens or after an invalid speed", () => {
		const { client, socket, errors } = harness();
		expect(client.sendCommand({ kind: "pause" })).toBe(false);
		socket.open();
		expect(client.sendCommand({ kind: "speed", speed: 0 })).toBe(false);
		expect(socket.sent).toHaveLength(0);
		expect(errors).toEqual(["Session speed must be finite and greater than zero"]);
	});

	it("reports socket failures and stops delivering after close", () => {
		const { client, socket, snapshots, errors, states } = harness();
		socket.open();
		socket.fail();
		expect(states).toEqual(["connecting", "open", "error"]);
		expect(errors).toEqual(["WebSocket connection error"]);

		client.close();
		socket.receive(makeSnapshot(0));
		expect(snapshots).toHaveLength(0);
	});
});
