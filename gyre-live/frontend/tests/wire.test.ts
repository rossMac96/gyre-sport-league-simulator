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
		},
		events: [
			{
				kind: "action_selected",
				tick: 3,
				time_s: 0.06,
				player_id: "home-1",
				action: { kind: "pass", target_player_id: "home-2" },
				detail: null,
			},
			{
				kind: "action_completed",
				tick: 4,
				time_s: 0.08,
				player_id: "home-1",
				action: { kind: "shot", target: { x: 0, y: 5 } },
				detail: "resolved",
			},
			{
				kind: "action_interrupted",
				tick: 5,
				time_s: 0.1,
				player_id: "away-1",
				action: null,
				detail: null,
			},
			{
				kind: "decision_unavailable",
				tick: 6,
				time_s: 0.12,
				player_id: "away-1",
				action: null,
				detail: "no legal candidate",
			},
		],
	};
}

describe("wire contracts", () => {
	it("parses a complete resolved snapshot without changing its values", () => {
		const snapshot = makeSnapshot();
		const result = parseSocketMessage(JSON.stringify(snapshot));

		expect(result).toEqual({ ok: true, kind: "snapshot", snapshot });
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

	it("rejects invalid snapshot constraints and malformed transport errors", () => {
		const snapshot = makeSnapshot();
		snapshot.tick = -1;
		expect(parseSocketMessage(JSON.stringify(snapshot)).ok).toBe(false);
		expect(parseSocketMessage(JSON.stringify({ kind: "error", message: "" })).ok).toBe(
			false,
		);
	});
});
