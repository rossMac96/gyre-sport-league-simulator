import { describe, expect, it } from "vitest";
import { parseSocketMessage } from "../src/wire/parse";
import type {
	CanonicalSessionCommand,
	DecisionContext,
	MatchConfig,
	MatchSnapshot,
	SessionCommand,
} from "../src/wire/types";

function makeSnapshot(): MatchSnapshot {
	return {
		tick: 3,
		time_s: 0.06,
		status: "running",
		speed: 1.5,
		players: [
			{
				id: "home-1",
				team_id: "home",
				position: { x: 1, y: 2 },
				velocity: { x: 0, y: 0 },
				on_pitch: true,
				active_action: { kind: "carry", target: { x: 3, y: 4 } },
			},
			{
				id: "home-2",
				team_id: "home",
				position: { x: -1, y: 2 },
				velocity: { x: 0, y: 0 },
				on_pitch: true,
				active_action: { kind: "hold", duration_s: 0.5 },
			},
			{
				id: "away-1",
				team_id: "away",
				position: { x: 0, y: -2 },
				velocity: { x: 0, y: 0 },
				on_pitch: true,
				active_action: null,
			},
		],
		ball: {
			position: { x: 1, y: 2, z: 1 },
			velocity: { x: 0, y: 0, z: 0 },
			state: "held",
			carrier_id: "home-1",
			dead: false,
			visible: true,
			last_touch_player_id: "home-1",
			flight_kind: null,
		},
		keep: {
			position: { x: 0, y: 0 },
			heading_deg: 90,
			window_half_angle_deg: 12,
			angular_velocity_deg_s: 6,
		},
		score: { home: 2, away: 1 },
		possession: {
			player_id: "home-1",
			seconds_remaining: 3.5,
			steps_remaining: 2,
			seconds_elapsed: 0.5,
			steps_taken: 2,
		},
		events: [
			{
				kind: "action_selected",
				tick: 3,
				time_s: 0.06,
				player_id: "home-1",
				action: { kind: "pass", target_player_id: "home-2" },
				detail: null,
				team_id: null,
				points: null,
				outcome: null,
				target_player_id: null,
				cause: null,
			},
			{
				kind: "action_completed",
				tick: 4,
				time_s: 0.08,
				player_id: "home-1",
				action: { kind: "shot", target: { x: 0, y: 5 } },
				detail: "resolved",
				team_id: null,
				points: null,
				outcome: null,
				target_player_id: null,
				cause: null,
			},
			{
				kind: "action_interrupted",
				tick: 5,
				time_s: 0.1,
				player_id: "away-1",
				action: null,
				detail: null,
				team_id: null,
				points: null,
				outcome: null,
				target_player_id: null,
				cause: null,
			},
			{
				kind: "decision_unavailable",
				tick: 6,
				time_s: 0.12,
				player_id: "away-1",
				action: null,
				detail: "no legal candidate",
				team_id: null,
				points: null,
				outcome: null,
				target_player_id: null,
				cause: null,
			},
		],
	};
}

interface RawSnapshot {
	[key: string]: unknown;
	ball: Record<string, unknown>;
	possession: Record<string, unknown>;
	events: Array<Record<string, unknown>>;
}

function rawSnapshot(): RawSnapshot {
	return JSON.parse(JSON.stringify(makeSnapshot())) as RawSnapshot;
}

function legacySnapshot(): RawSnapshot {
	const value = rawSnapshot();
	for (const key of ["dead", "visible", "last_touch_player_id", "flight_kind"]) {
		delete value.ball[key];
	}
	for (const key of ["seconds_elapsed", "steps_taken"]) {
		delete value.possession[key];
	}
	for (const event of value.events) {
		for (const key of ["team_id", "points", "outcome", "target_player_id", "cause"]) {
			delete event[key];
		}
	}
	return value;
}

describe("wire contracts", () => {
	it("parses a complete resolved snapshot without changing its values", () => {
		const snapshot = makeSnapshot();
		const result = parseSocketMessage(JSON.stringify(snapshot));

		expect(result).toEqual({ ok: true, kind: "snapshot", snapshot });
	});

	it("defaults additive fields when parsing a legacy snapshot", () => {
		const result = parseSocketMessage(JSON.stringify(legacySnapshot()));
		if (!result.ok || result.kind !== "snapshot") {
			throw new Error("expected a valid legacy snapshot");
		}

		expect(result.snapshot.ball).toMatchObject({
			dead: false,
			visible: true,
			last_touch_player_id: null,
			flight_kind: null,
		});
		expect(result.snapshot.possession).toMatchObject({
			seconds_elapsed: 0,
			steps_taken: 0,
		});
		for (const event of result.snapshot.events) {
			expect(event).toMatchObject({
				team_id: null,
				points: null,
				outcome: null,
				target_player_id: null,
				cause: null,
			});
		}
	});

	it("preserves resolved ball, possession, and event metadata", () => {
		const snapshot = makeSnapshot();
		snapshot.ball = {
			...snapshot.ball,
			dead: true,
			visible: false,
			last_touch_player_id: "away-1",
			flight_kind: "shot",
		};
		if (snapshot.possession === null) {
			throw new Error("expected possession fixture");
		}
		snapshot.possession.seconds_elapsed = 1.25;
		snapshot.possession.steps_taken = 3;
		snapshot.events = [
			{
				kind: "score",
				tick: 7,
				time_s: 0.14,
				player_id: "home-1",
				action: null,
				detail: "window crossing",
				team_id: "home",
				points: 2,
				outcome: "goal",
				target_player_id: "home-2",
				cause: "resolved cross",
			},
		];

		const result = parseSocketMessage(JSON.stringify(snapshot));
		if (!result.ok || result.kind !== "snapshot") {
			throw new Error("expected a valid Sequence 4 snapshot");
		}
		expect(result.snapshot.ball).toMatchObject({
			dead: true,
			visible: false,
			last_touch_player_id: "away-1",
			flight_kind: "shot",
		});
		expect(result.snapshot.possession).toMatchObject({
			seconds_elapsed: 1.25,
			steps_taken: 3,
		});
		expect(result.snapshot.events[0]).toMatchObject({
			kind: "score",
			team_id: "home",
			points: 2,
			outcome: "goal",
			target_player_id: "home-2",
			cause: "resolved cross",
		});
	});

	it("keeps backend transport errors separate from snapshots", () => {
		const error = { kind: "error", message: "Invalid session command" } as const;
		expect(parseSocketMessage(JSON.stringify(error))).toEqual({
			ok: true,
			kind: "error",
			error,
		});
	});

	it("covers the configuration, decision context, and session command values", () => {
		const snapshot = makeSnapshot();
		const config: MatchConfig = {
			seed: 7,
			num_players: 2,
			fixed_step_s: 0.02,
			rotation_rpm: 1,
			initial_heading_deg: 0,
		};
		const context: DecisionContext = {
			time_s: snapshot.time_s,
			possession: snapshot.possession,
			keep: snapshot.keep,
			teammates: snapshot.players.slice(0, 2),
			opponents: snapshot.players.slice(2),
			active_action: null,
			free_pass_pending: false,
		};
		const commands: SessionCommand[] = [
			{ kind: "pause" },
			{ kind: "resume" },
			{ kind: "speed", speed: 2 },
			{ kind: "set_speed", speed: 0.5 },
		];
		const canonical: CanonicalSessionCommand[] = [
			{ kind: "pause" },
			{ kind: "resume" },
			{ kind: "speed", speed: 2 },
		];

		expect(config.fixed_step_s).toBe(0.02);
		expect(context.teammates).toHaveLength(2);
		expect(commands).toHaveLength(4);
		expect(canonical).toHaveLength(3);
	});
});

describe("WebSocket message guards", () => {
	it("reports malformed JSON and non-text data", () => {
		expect(parseSocketMessage("{not json")).toEqual({
			ok: false,
			error: "WebSocket message is not valid JSON",
		});
		expect(parseSocketMessage({ tick: 0 })).toEqual({
			ok: false,
			error: "WebSocket message must be text",
		});
	});

	it("reports unrelated messages instead of treating them as snapshots", () => {
		expect(parseSocketMessage(JSON.stringify({ kind: "other" }))).toEqual({
			ok: false,
			error: "message.kind: unrelated WebSocket message",
		});
	});

	it("reports the nested path of a malformed action", () => {
		const snapshot = makeSnapshot();
		const player = snapshot.players[0];
		if (player === undefined) {
			throw new Error("fixture player missing");
		}
		player.active_action = { kind: "pass", target_player_id: "" };

		const result = parseSocketMessage(JSON.stringify(snapshot));
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(result.error).toContain("players[0].active_action.target_player_id");
		}
	});

	it("rejects malformed additive fields instead of applying legacy defaults", () => {
		const invalidCases: Array<{
			path: string;
			mutate: (value: RawSnapshot) => void;
		}> = [
			{ path: "ball.dead", mutate: (value) => (value.ball.dead = "yes") },
			{ path: "ball.visible", mutate: (value) => (value.ball.visible = 1) },
			{
				path: "ball.last_touch_player_id",
				mutate: (value) => (value.ball.last_touch_player_id = ""),
			},
			{ path: "ball.flight_kind", mutate: (value) => (value.ball.flight_kind = "invalid") },
			{
				path: "possession.seconds_elapsed",
				mutate: (value) => (value.possession.seconds_elapsed = -1),
			},
			{
				path: "possession.steps_taken",
				mutate: (value) => (value.possession.steps_taken = 1.5),
			},
			{ path: "events[0].team_id", mutate: (value) => (value.events[0]!.team_id = "") },
			{ path: "events[0].points", mutate: (value) => (value.events[0]!.points = 3) },
			{ path: "events[0].outcome", mutate: (value) => (value.events[0]!.outcome = 4) },
			{
				path: "events[0].target_player_id",
				mutate: (value) => (value.events[0]!.target_player_id = ""),
			},
			{ path: "events[0].cause", mutate: (value) => (value.events[0]!.cause = false) },
			{ path: "events[0].kind", mutate: (value) => (value.events[0]!.kind = "unknown") },
		];

		for (const testCase of invalidCases) {
			const value = rawSnapshot();
			testCase.mutate(value);
			const result = parseSocketMessage(JSON.stringify(value));
			expect(result.ok).toBe(false);
			if (!result.ok) {
				expect(result.error).toContain(testCase.path);
			}
		}
	});

	it("rejects invalid snapshot constraints and malformed transport errors", () => {
		const snapshot = makeSnapshot();
		snapshot.tick = -1;
		expect(parseSocketMessage(JSON.stringify(snapshot)).ok).toBe(false);
		expect(parseSocketMessage(JSON.stringify({ kind: "error", message: "" })).ok).toBe(
			false,
		);
	});
});
