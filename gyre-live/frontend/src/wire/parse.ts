// The WebSocket previously had no browser-side schema guard. These parsers
// validate resolved JSON values and return errors instead of throwing into the
// viewer; they never infer or simulate match state.
import type {
	BallState,
	KeepState,
	MatchEvent,
	MatchEventKind,
	MatchSnapshot,
	PlayerAction,
	PlayerState,
	PossessionState,
	ScoreState,
	ServiceError,
	Vec2,
	Vec3,
} from "./types";

type JsonObject = Record<string, unknown>;

interface NumberRules {
	integer?: boolean;
	min?: number;
	max?: number;
	exclusiveMin?: number;
}

class WireValidationError extends Error {}

function fail(path: string, expected: string): never {
	throw new WireValidationError(`${path}: expected ${expected}`);
}

function asObject(value: unknown, path: string): JsonObject {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		fail(path, "a JSON object");
	}
	return value as JsonObject;
}

function numberField(
	record: JsonObject,
	key: string,
	path: string,
	rules: NumberRules = {},
): number {
	const value = record[key];
	if (typeof value !== "number" || !Number.isFinite(value)) {
		fail(`${path}.${key}`, "a finite number");
	}
	if (rules.integer === true && !Number.isInteger(value)) {
		fail(`${path}.${key}`, "an integer");
	}
	if (rules.min !== undefined && value < rules.min) {
		fail(`${path}.${key}`, `a number >= ${rules.min}`);
	}
	if (rules.max !== undefined && value > rules.max) {
		fail(`${path}.${key}`, `a number <= ${rules.max}`);
	}
	if (rules.exclusiveMin !== undefined && value <= rules.exclusiveMin) {
		fail(`${path}.${key}`, `a number > ${rules.exclusiveMin}`);
	}
	return value;
}

function stringField(record: JsonObject, key: string, path: string, nonEmpty = false): string {
	const value = record[key];
	if (typeof value !== "string" || (nonEmpty && value.length === 0)) {
		fail(`${path}.${key}`, nonEmpty ? "a non-empty string" : "a string");
	}
	return value;
}

function booleanField(record: JsonObject, key: string, path: string): boolean {
	const value = record[key];
	if (typeof value !== "boolean") {
		fail(`${path}.${key}`, "a boolean");
	}
	return value;
}

function optionalBooleanField(
	record: JsonObject,
	key: string,
	path: string,
	defaultValue: boolean,
): boolean {
	return record[key] === undefined ? defaultValue : booleanField(record, key, path);
}

function nullableStringField(
	record: JsonObject,
	key: string,
	path: string,
	nonEmpty = false,
): string | null {
	const value = record[key];
	if (value === undefined || value === null) {
		return null;
	}
	return stringField(record, key, path, nonEmpty);
}

function arrayField(record: JsonObject, key: string, path: string): unknown[] {
	const value = record[key];
	if (!Array.isArray(value)) {
		fail(`${path}.${key}`, "an array");
	}
	return value;
}

function literalField<T extends string>(
	record: JsonObject,
	key: string,
	path: string,
	values: readonly T[],
): T {
	const value = record[key];
	if (typeof value !== "string" || !values.includes(value as T)) {
		fail(`${path}.${key}`, values.join(", "));
	}
	return value as T;
}

function nullableLiteralField<T extends string>(
	record: JsonObject,
	key: string,
	path: string,
	values: readonly T[],
): T | null {
	const value = record[key];
	if (value === undefined || value === null) {
		return null;
	}
	return literalField(record, key, path, values);
}

function nullablePointsField(record: JsonObject, key: string, path: string): 1 | 2 | null {
	const value = record[key];
	if (value === undefined || value === null) {
		return null;
	}
	const points = numberField(record, key, path, { integer: true, min: 1, max: 2 });
	if (points !== 1 && points !== 2) {
		return fail(`${path}.${key}`, "1 or 2");
	}
	return points;
}

function parseVec2(value: unknown, path: string): Vec2 {
	const record = asObject(value, path);
	return {
		x: numberField(record, "x", path),
		y: numberField(record, "y", path),
	};
}

function parseVec3(value: unknown, path: string): Vec3 {
	const record = asObject(value, path);
	return {
		x: numberField(record, "x", path),
		y: numberField(record, "y", path),
		z: numberField(record, "z", path),
	};
}

function parsePlayerAction(value: unknown, path: string): PlayerAction {
	const record = asObject(value, path);
	switch (record.kind) {
		case "hold":
			return {
				kind: "hold",
				duration_s: numberField(record, "duration_s", path, { exclusiveMin: 0 }),
			};
		case "carry":
			return { kind: "carry", target: parseVec2(record.target, `${path}.target`) };
		case "pass":
			return {
				kind: "pass",
				target_player_id: stringField(record, "target_player_id", path, true),
			};
		case "shot":
			return { kind: "shot", target: parseVec2(record.target, `${path}.target`) };
		default:
			return fail(`${path}.kind`, "hold, carry, pass, or shot");
	}
}

function parsePlayer(value: unknown, path: string): PlayerState {
	const record = asObject(value, path);
	const activeAction = record.active_action;
	return {
		id: stringField(record, "id", path, true),
		team_id: stringField(record, "team_id", path, true),
		position: parseVec2(record.position, `${path}.position`),
		velocity: parseVec2(record.velocity, `${path}.velocity`),
		on_pitch: booleanField(record, "on_pitch", path),
		active_action:
			activeAction === null
				? null
				: parsePlayerAction(activeAction, `${path}.active_action`),
	};
}

function parseBall(value: unknown, path: string): BallState {
	const record = asObject(value, path);
	const carrierId = record.carrier_id;
	return {
		position: parseVec3(record.position, `${path}.position`),
		velocity: parseVec3(record.velocity, `${path}.velocity`),
		state: literalField(record, "state", path, ["held", "loose", "flight"] as const),
		carrier_id:
			carrierId === null ? null : stringField(record, "carrier_id", path, true),
		dead: optionalBooleanField(record, "dead", path, false),
		visible: optionalBooleanField(record, "visible", path, true),
		last_touch_player_id: nullableStringField(record, "last_touch_player_id", path, true),
		flight_kind: nullableLiteralField(record, "flight_kind", path, [
			"pass",
			"shot",
			"loose",
		] as const),
	};
}

function parseKeep(value: unknown, path: string): KeepState {
	const record = asObject(value, path);
	return {
		position: parseVec2(record.position, `${path}.position`),
		heading_deg: numberField(record, "heading_deg", path),
		window_half_angle_deg: numberField(record, "window_half_angle_deg", path, {
			exclusiveMin: 0,
			max: 180,
		}),
		angular_velocity_deg_s: numberField(record, "angular_velocity_deg_s", path),
	};
}

function parsePossession(value: unknown, path: string): PossessionState {
	const record = asObject(value, path);
	return {
		player_id: stringField(record, "player_id", path, true),
		seconds_remaining: numberField(record, "seconds_remaining", path, { min: 0 }),
		steps_remaining: numberField(record, "steps_remaining", path, { min: 0 }),
		seconds_elapsed:
			record.seconds_elapsed === undefined
				? 0
				: numberField(record, "seconds_elapsed", path, { min: 0 }),
		steps_taken:
			record.steps_taken === undefined
				? 0
				: numberField(record, "steps_taken", path, { integer: true, min: 0 }),
	};
}

function parseScore(value: unknown, path: string): ScoreState {
	const record = asObject(value, path);
	return {
		home: numberField(record, "home", path, { integer: true, min: 0 }),
		away: numberField(record, "away", path, { integer: true, min: 0 }),
	};
}

const eventKinds: readonly MatchEventKind[] = [
	"action_selected",
	"action_completed",
	"action_interrupted",
	"decision_unavailable",
	"pass",
	"catch",
	"shot",
	"shot_miss",
	"turnover",
	"score",
	"spout",
	"foul",
	"possession",
	"ball_loose",
];

function parseEvent(value: unknown, path: string): MatchEvent {
	const record = asObject(value, path);
	const action = record.action;
	const detail = record.detail;
	return {
		kind: literalField(record, "kind", path, eventKinds),
		tick: numberField(record, "tick", path, { integer: true, min: 0 }),
		time_s: numberField(record, "time_s", path, { min: 0 }),
		player_id: stringField(record, "player_id", path, true),
		action:
			action === null ? null : parsePlayerAction(action, `${path}.action`),
		detail: detail === null ? null : stringField(record, "detail", path),
		team_id: nullableStringField(record, "team_id", path, true),
		points: nullablePointsField(record, "points", path),
		outcome: nullableStringField(record, "outcome", path),
		target_player_id: nullableStringField(record, "target_player_id", path, true),
		cause: nullableStringField(record, "cause", path),
	};
}

function parseSnapshot(value: unknown, path = "snapshot"): MatchSnapshot {
	const record = asObject(value, path);
	const possession = record.possession;
	return {
		tick: numberField(record, "tick", path, { integer: true, min: 0 }),
		time_s: numberField(record, "time_s", path, { min: 0 }),
		status: literalField(record, "status", path, ["running", "paused"] as const),
		speed: numberField(record, "speed", path, { exclusiveMin: 0 }),
		players: arrayField(record, "players", path).map((player, index) =>
			parsePlayer(player, `${path}.players[${index}]`),
		),
		ball: parseBall(record.ball, `${path}.ball`),
		keep: parseKeep(record.keep, `${path}.keep`),
		score: parseScore(record.score, `${path}.score`),
		possession:
			possession === null
				? null
				: parsePossession(possession, `${path}.possession`),
		events: arrayField(record, "events", path).map((event, index) =>
			parseEvent(event, `${path}.events[${index}]`),
		),
	};
}

function parseServiceError(value: unknown, path = "message"): ServiceError {
	const record = asObject(value, path);
	return {
		kind: literalField(record, "kind", path, ["error"] as const),
		message: stringField(record, "message", path, true),
	};
}

export type SocketMessageParseResult =
	| { ok: true; kind: "snapshot"; snapshot: MatchSnapshot }
	| { ok: true; kind: "error"; error: ServiceError }
	| { ok: false; error: string };

function validationMessage(error: unknown): string {
	return error instanceof WireValidationError
		? error.message
		: "Invalid WebSocket message";
}

/**
 * Parse one text WebSocket message. Invalid JSON, malformed snapshots, and
 * unrelated objects are reported as `{ ok: false }` rather than thrown.
 */
export function parseSocketMessage(data: unknown): SocketMessageParseResult {
	if (typeof data !== "string") {
		return { ok: false, error: "WebSocket message must be text" };
	}

	let value: unknown;
	try {
		value = JSON.parse(data) as unknown;
	} catch {
		return { ok: false, error: "WebSocket message is not valid JSON" };
	}

	try {
		const record = asObject(value, "message");
		if (record.kind === "error") {
			return { ok: true, kind: "error", error: parseServiceError(record) };
		}
		if ("kind" in record) {
			return { ok: false, error: "message.kind: unrelated WebSocket message" };
		}
		return { ok: true, kind: "snapshot", snapshot: parseSnapshot(record) };
	} catch (error) {
		return { ok: false, error: validationMessage(error) };
	}
}
