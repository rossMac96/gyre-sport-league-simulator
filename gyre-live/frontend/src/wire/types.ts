// Plain data contracts mirror the Python Pydantic JSON models. Keeping these
// types local prevents the viewer from importing the old engine or film code.
export interface Vec2 {
	x: number;
	y: number;
}

export interface Vec3 {
	x: number;
	y: number;
	z: number;
}

export interface HoldAction {
	kind: "hold";
	duration_s: number;
}

export interface CarryAction {
	kind: "carry";
	target: Vec2;
}

export interface PassAction {
	kind: "pass";
	target_player_id: string;
}

export interface ShotAction {
	kind: "shot";
	target: Vec2;
}

export type PlayerAction = HoldAction | CarryAction | PassAction | ShotAction;

export interface PlayerState {
	id: string;
	team_id: string;
	position: Vec2;
	velocity: Vec2;
	on_pitch: boolean;
	active_action: PlayerAction | null;
}

export type BallStateKind = "held" | "loose" | "flight";
export type BallFlightKind = "pass" | "shot" | "loose";

export interface BallState {
	position: Vec3;
	velocity: Vec3;
	state: BallStateKind;
	carrier_id: string | null;
	dead: boolean;
	visible: boolean;
	last_touch_player_id: string | null;
	flight_kind: BallFlightKind | null;
}

export interface KeepState {
	position: Vec2;
	heading_deg: number;
	window_half_angle_deg: number;
	angular_velocity_deg_s: number;
}

export interface PossessionState {
	player_id: string;
	seconds_remaining: number;
	steps_remaining: number;
	seconds_elapsed: number;
	steps_taken: number;
}

export interface ScoreState {
	home: number;
	away: number;
}

export type MatchEventKind =
	| "action_selected"
	| "action_completed"
	| "action_interrupted"
	| "decision_unavailable"
	| "pass"
	| "catch"
	| "shot"
	| "shot_miss"
	| "turnover"
	| "score"
	| "spout"
	| "foul"
	| "possession"
	| "ball_loose";

export interface MatchEvent {
	kind: MatchEventKind;
	tick: number;
	time_s: number;
	player_id: string;
	action: PlayerAction | null;
	detail: string | null;
	team_id: string | null;
	points: 1 | 2 | null;
	outcome: string | null;
	target_player_id: string | null;
	cause: string | null;
}

export type SessionStatus = "running" | "paused";

export interface MatchSnapshot {
	tick: number;
	time_s: number;
	status: SessionStatus;
	speed: number;
	players: PlayerState[];
	ball: BallState;
	keep: KeepState;
	score: ScoreState;
	possession: PossessionState | null;
	events: MatchEvent[];
}

export interface MatchConfig {
	seed: number;
	num_players: number;
	fixed_step_s: number;
	rotation_rpm: number;
	initial_heading_deg: number;
}

export interface DecisionContext {
	time_s: number;
	possession: PossessionState | null;
	keep: KeepState;
	teammates: PlayerState[];
	opponents: PlayerState[];
	active_action: PlayerAction | null;
	free_pass_pending: boolean;
}

export interface PauseCommand {
	kind: "pause";
}

export interface ResumeCommand {
	kind: "resume";
}

/** Canonical outbound speed command. */
export interface SpeedCommand {
	kind: "speed";
	speed: number;
}

/** The backend also accepts this serialized alias on input. */
export interface SetSpeedCommand {
	kind: "set_speed";
	speed: number;
}

export type SessionControlCommand =
	| PauseCommand
	| ResumeCommand
	| SpeedCommand
	| SetSpeedCommand;
export type SessionCommand = SessionControlCommand;

/** Commands the frontend should emit; input aliases are not needed there. */
export type CanonicalSessionCommand = PauseCommand | ResumeCommand | SpeedCommand;

export interface ServiceError {
	kind: "error";
	message: string;
}

export type TransportError = ServiceError;
export type ServerMessage = MatchSnapshot | ServiceError;
