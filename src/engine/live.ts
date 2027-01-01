/** Detached physical state shared by incremental matches and recorded playback. */
import type { MatchEvent, Side, TurnNumber } from "./events";
import type { MatchResult } from "./types";
import type { BallState, MatchState, PlayerLive, PlayerMode, Vec2 } from "./positional/state";
import { dist, leapHeightAt, player, polarOf } from "./positional/state";
import { offsetFromHeading, signedDelta, toPolar, wrapDeg, hypot } from "../geometry/angles";
import { sampleBall } from "./positional/ballMotion";
import { ARRIVE_TOL, MARK_STANDOFF, PASS_MAX_M, STEP_LENGTH, STRIP_RANGE, WARDEN_REST_OFFSET_DEG } from "./positional/constants";
import { PRESS_FADE_M, carrierPlay, ramp } from "./positional/play";

type FlightState = Extract<BallState, { kind: "flight" }>;

/**
 * What an athlete is doing, as the presentation names it. The defensive half of this
 * vocabulary -- `mark`, `close`, `press`, `guard`, `strip` -- names nothing the engine
 * decides on: every one of them is read off a duty `assignTargets` already resolved, the
 * strip pressure the loop already charges, or a possession the loop already took. Before
 * it, `block` was the only defensive word here, and a marker holding his stance, a Pivot
 * closing the carrier and the Warden set on the axis all published as `run` or `idle` --
 * the same words as an attacker standing on a formation point.
 *
 * The attacking half is the mirror of it and decides on nothing either: `shield` is the
 * carrier with the presser the strip hazard is charging inside a stride of him, `set` is
 * a carrier the loop has decided to hold and who is reading the Window, and `show` and
 * `cut` are his teammates on their routes, standing and running. Before them a pressed
 * carrier cradled the ball at his chest with a hand at it, a set shooter held it the same
 * way while he watched his own hands, and every receiver stood on his point exactly as a
 * bystander stands.
 */
export type PlayerAction = "idle" | "run" | "carry" | "hold" | "releaseRecover" | "pass" | "wallPass" | "shot" | "block" | "chase" | "procedure" | "off"
	| "mark" | "close" | "press" | "guard" | "strip"
	| "shield" | "set" | "show" | "cut" | "turned";

/**
 * What a defensive action is played against: where the man (or the ball) is, and how much
 * of the body is on him. `weight` is 1 with the duty in hand and fades to 0 with the
 * distance to it, so a marker still running to his man is drawn running and takes the
 * stance as he arrives, without a switch anywhere. Absent on anyone without a duty.
 *
 * The attacking words use it the same way: the presser a `shield` is turned against,
 * the Keep a `set` carrier is reading, the carrier a `show` or a `cut` is for. A set's
 * weight is faded over time rather than metres -- the hold is decided in one tick, and a
 * carrier does not get set in one -- and over his own speed, since a set is a standing
 * thing and a running hold is a carry.
 */
export interface PlayerEngage {
	at: Vec2;
	weight: number;
}

export interface MatchSnapshot {
	/** Running match seconds at the latest resolved engine tick; frozen during stoppages. */
	t: number;
	/** Presentation seconds, including stopped-clock procedures. */
	elapsedSec: number;
	phase: MatchState["phase"];
	turn: TurnNumber;
	clock: number;
	heading: number;
	direction: "cw" | "ccw";
	score: { home: number; away: number };
	ball: {
		kind: BallState["kind"];
		pos: Vec2 | null;
		height: number;
		velocity: { x: number; y: number; z: number };
		visible: boolean;
		carrier: string | null;
		gather: Extract<BallState, { kind: "held" }>["gather"] | null;
		flight: Pick<FlightState, "purpose" | "by" | "intended" | "releaseT" | "arriveT" | "timeBase" | "trajectory" | "touch" | "hands" | "releasePlay"> | null;
	};
	players: { id: string; side: Side; pos: Vec2; vel: Vec2; onPitch: boolean; visible: boolean; isWarden: boolean; mode: PlayerMode; facing: number; action: PlayerAction;
		/** The man or the ball a defensive action is played against; null for everyone else. */
		engage: PlayerEngage | null;
		/** How far this athlete's hips are off the floor, m (6.5). Zero for anyone on it,
		 * which is almost everyone on almost every tick; the rig reads it as the arc. */
		lift: number;
		/** How tired this athlete is, 0 fresh and 1 spent. It already reaches the picture
		 * indirectly -- the speed cap slows a tired athlete and the rig draws the slower
		 * gait -- but a tired body does not simply move slower, it carries itself
		 * differently: lower hips, more trunk, less arm. Nothing in a velocity says that,
		 * and this is the only number that does. */
		fatigue: number }[];
}

export interface LiveMatchFrame {
	snapshot: MatchSnapshot;
	/** Newly resolved events, once per advance, including when result events are disabled. */
	events: MatchEvent[];
	result: MatchResult | null;
}

export interface LiveMatch {
	/** Absolute elapsed seconds, including stoppages. Finite, nonnegative and monotonic. */
	advanceTo(timeSec: number): LiveMatchFrame;
}

/**
 * How near a duty has to be before the body is playing it. A marker or a closer is fully
 * on his man from the stand-off plus ENGAGE_NEAR_M and not at all beyond the stand-off
 * plus ENGAGE_FAR_M; between the two he is arriving. The Warden is set on the axis by how
 * far inside the cone the carrier is, over the band from the practical half-angle to the
 * offset at which he rests (10.2), and by how close the carrier has come: fully for
 * anyone inside the Field, not at all for a carrier still out on the Verge.
 */
const ENGAGE_NEAR_M = 0.6, ENGAGE_FAR_M = 3.0;
const GUARD_NEAR_M = 9, GUARD_FAR_M = 15;
/** A teammate shows for a pass the carrier could throw; over the last metres of `PASS_MAX_M` he stops asking. */
const SHOW_FADE_M = 4;
/** How long after a teammate takes the ball a receiver's hands take to come up, and how
 * long after he lets it go they take to come down, s. Read off the possession record
 * and the flight's own release: without them every receiver's hands went up on the
 * frame of the catch and down on the frame of the throw. */
const SHOW_RISE_SEC = 0.35, SHOW_FADE_SEC = 0.35;
/** How long the defence takes to set up on a possession, s: a duty a marker already
 * stood at is taken over a beat, not on the tick the ball changed hands. */
const DUTY_RISE_SEC = 0.3;
/** Past this a receiver is running his route rather than standing on it: the word is `cut`, the engagement the same. */
/**
 * How far off the point he is running an athlete has to be to be running to it, m.
 *
 * This is the whole of the difference between `show` and `cut`, and between `mark` and
 * `turned`, and it is deliberately a distance rather than a decision. Neither word names
 * something the engine chose: an athlete is not told to cut, he is somewhere other than
 * where he is going, and a marker is not told he has been beaten, his man is going
 * somewhere and he is not with him. Both fall out of positions the tick already
 * resolved, which is why they last exactly as long as the thing they describe and stop
 * when it stops -- where the speed threshold they replace changed twice a stride and
 * meant nothing either time.
 *
 * A stride past the arrival tolerance (ARRIVE_TOL): nearer than this he is on his
 * point, and walking along the arc under the Keep's rotation is not a break. The
 * integrator tracks a drifting point ARRIVE_SETTLE_M + speed * ARRIVE_EASE_SEC behind
 * it, well inside this at any walk.
 */
const BREAK_M = ARRIVE_TOL + STEP_LENGTH;
/** Daylight past the stand-off before a marker whose man is breaking, and losing ground to
 * him, is a marker who has been turned by it, m: a whole body's width. Inside it he is
 * still marking, however fast his man is going. */
const TURNED_M = 0.7;
/** How long after a strip the snatch is still what the thief's body is doing, s. The
 * gather the engine starts at the same instant is a quarter of a second; this outlives
 * it by the pull-in. */
const STRIP_WINDOW_SEC = 0.35;

/** The carrier's play this tick, if the ball is held (`play.ts`): resolved state, read once per snapshot. */
/** Whether an athlete is somewhere other than the point he is running to. */
const offPoint = (p: PlayerLive): boolean => p.target !== null && dist(p.pos, p.target) > BREAK_M;

/**
 * How fast the gap between two athletes is opening, m/s: negative while it closes.
 *
 * This is what separates a marker who has been turned from one who has not arrived yet.
 * By position alone the two are the same picture -- a body a stride too far from his man
 * -- and the difference between them is not a fact anybody recorded, it is which way the
 * distance is going. A defender closing is still marking however far out he is; a
 * defender being left is not, however close he started.
 */
const rangeRate = (a: PlayerLive, b: PlayerLive): number => {
	const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y;
	const d = hypot(dx, dy);
	return d < 1e-6 ? 0 : ((b.vel.x - a.vel.x) * dx + (b.vel.y - a.vel.y) * dy) / d;
};

const playOf = (s: MatchState): ReturnType<typeof carrierPlay> | null =>
	s.ball.kind === "held" ? carrierPlay(s, player(s, s.ball.by)) : null;

/**
 * What this athlete is doing and against whom. `play` is what `playOf` found, passed in
 * so a fourteen-athlete snapshot reads the carrier's neighbourhood once.
 */
const dutyOf = (s: MatchState, p: PlayerLive, play: ReturnType<typeof playOf>): { action: PlayerAction; engage: PlayerEngage | null } => {
	const presser = play?.presser ?? null;
	const none = (action: PlayerAction) => ({ action, engage: null });
	if (p.transition) return none("procedure");
	if (!p.onPitch) return none("off");
	if (p.mode === "procedure" || p.mode === "gate") return none("procedure");
	if (s.ball.kind === "flight" && s.ball.touch?.by === p.id && s.ball.touch.resolved) {
		const time = s.ball.timeBase === "elapsed" ? s.elapsedSec : s.t;
		if (time >= s.ball.touch.atT && time - s.ball.touch.atT < 0.25) return none("block");
	}
	if (s.ball.kind === "held" && s.ball.by === p.id) {
		// The thief's snatch, drawn against where the ball was taken from: the carrier who
		// had it is the man standing there. The engine's own gather (`ball.gather`) runs
		// alongside and brings the ball into the hands; this is the body that went for it.
		// The weight is what is left of the window, 1 at the strip and 0 at its end, so a
		// stateless pose can time the snatch off it.
		if (s.t - p.stripT < STRIP_WINDOW_SEC) return { action: "strip", engage: { at: { ...s.ball.gather?.from ?? p.pos }, weight: 1 - (s.t - p.stripT) / STRIP_WINDOW_SEC } };
		// The shield outranks whatever the carrier was doing with the ball: a defender
		// inside a stride of him is being charged the strip hazard every tick, and the
		// body that answers that turns between the two and takes the ball to the far hip
		// -- standing, holding or on the move, since the rig poses the carry off the ball
		// and not off the word. The same search and the same fade the press reads, so the
		// two athletes engage on the same frame.
		if (play && play.shield > 1e-6 && presser !== null) return { action: "shield", engage: { at: { ...player(s, presser).pos }, weight: play.shield } };
		// A hold the loop decided is a carrier waiting for the Window: it is priced at the
		// value of where the ball is when the Window arrives, and the body that waits for
		// it is set to throw, eyes on the Keep. `play.ts` owns the rise, the speed fade and
		// the fade into a carry decided out of the set.
		if (play && play.set > 1e-6) return { action: "set", engage: { at: { x: 0, y: 0 }, weight: play.set } };
		if (s.ball.action) return none(s.ball.action.kind);
		return none("hold");
	}
	if (s.ball.kind === "flight" && s.ball.by === p.id) {
		const time = s.ball.timeBase === "elapsed" ? s.elapsedSec : s.t;
		if (time - s.ball.releaseT < 0.35 && s.ball.purpose !== "rebound") return none(s.ball.purpose === "recover" ? "releaseRecover" : s.ball.purpose);
	}
	if (p.mode === "ball") return none("chase");
	const speed = hypot(p.vel.x, p.vel.y);
	const moving = speed > 0.1;
	if (p.mode !== "formation") return none(moving ? "run" : "idle");
	// The carrier's teammates on their routes, standing on the point or running to it.
	// Both are played against the carrier -- the hands go up to him, the eyes are on
	// him -- and the engagement is one thing: the word changes with the gait so the
	// broadcast can say which, and the rig draws the same share either way, so nothing
	// switches at the speed it changes on. A receiver a pass cannot reach is not asking
	// for one, and the weight fades over the last metres of the pass range.
	// The hands come up over the first beat of the possession and down over the beat
	// after the release, read off the possession record and the flight's own release
	// time, so nothing on a receiver switches on the frame the ball changes hands.
	// Off the point he is running: a receiver getting somewhere is cutting, and one who is
	// there is showing. Nothing here is a decision the engine took -- only where he is.
	const breaking = offPoint(p);
	if (s.ball.kind === "held") {
		const c = player(s, s.ball.by);
		if (c.side === p.side) {
			const weight = (1 - ramp(dist(p.pos, c.pos), PASS_MAX_M - SHOW_FADE_M, PASS_MAX_M)) * ramp(s.t - s.ball.heldSinceT, 0, SHOW_RISE_SEC);
			if (weight > 1e-6) return { action: breaking ? "cut" : "show", engage: { at: { ...c.pos }, weight } };
		}
	} else if (s.ball.kind === "flight" && s.ball.side === p.side && s.ball.by !== p.id && s.ball.purpose !== "rebound") {
		const time = s.ball.timeBase === "elapsed" ? s.elapsedSec : s.t;
		const weight = (1 - ramp(dist(p.pos, s.ball.from), PASS_MAX_M - SHOW_FADE_M, PASS_MAX_M)) * (1 - ramp(time - s.ball.releaseT, 0, SHOW_FADE_SEC));
		if (weight > 1e-6) return { action: breaking ? "cut" : "show", engage: { at: { ...s.ball.from }, weight } };
	}
	// The press outranks the duty: whoever is within a stride of the carrier has his
	// hands at the ball, whatever the coach had him doing.
	if (presser === p.id && s.ball.kind === "held") {
		const c = player(s, s.ball.by);
		const weight = 1 - ramp(dist(p.pos, c.pos), STRIP_RANGE, STRIP_RANGE + PRESS_FADE_M);
		if (weight > 1e-6) return { action: "press", engage: { at: { ...c.pos }, weight } };
	}
	if (p.duty) {
		const on = player(s, p.duty.on);
		if (on.onPitch) {
			const d = dist(p.pos, on.pos);
			let weight: number;
			if (p.duty.kind === "warden") {
				const co = Math.abs(offsetFromHeading(polarOf(on.pos).bearing, s.heading, s.dir));
				weight = (1 - ramp(co, s.rs.practicalHalfAngleDeg, WARDEN_REST_OFFSET_DEG)) * (1 - ramp(d, GUARD_NEAR_M, GUARD_FAR_M));
			} else {
				weight = 1 - ramp(d, MARK_STANDOFF + ENGAGE_NEAR_M, MARK_STANDOFF + ENGAGE_FAR_M);
			}
			// And over the first beat of the possession: a duty the defender already stood
			// at is taken up over it, not on the tick the ball changed hands.
			weight *= ramp(s.t - s.possession.startT, 0, DUTY_RISE_SEC);
			if (weight > 1e-6) {
				// His man is going somewhere and he is not with him: the same man, the same
				// engagement, so nothing on the body moves when the word changes.
				const turned = p.duty.kind === "mark" && offPoint(on) && d > MARK_STANDOFF + TURNED_M && rangeRate(p, on) > 0;
				const action: PlayerAction = p.duty.kind === "warden" ? "guard"
					: p.duty.kind === "mark" ? (turned ? "turned" : "mark") : "close";
				return { action, engage: { at: { ...on.pos }, weight } };
			}
		}
	}
	return none(moving ? "run" : "idle");
};

const actionOf = (s: MatchState, p: PlayerLive): PlayerAction => dutyOf(s, p, playOf(s)).action;

/**
 * How much travel across a watching body a slide carries, in m/s. A slide's step
 * length and its base are the same measurement -- the feet are on the line of travel
 * -- so past this it is a gait no hip opens far enough for.
 */
const SLIDE_ACROSS = 1.4;
/**
 * The band over which an athlete stops being able to keep their eyes off their own
 * line at all. Below the first they can give ground and hold any angle; above the
 * second they are running, and a runner faces where they run.
 */
const GIVE_GROUND = 1.6, TURN_AND_RUN = 2.8;

/**
 * What this athlete has their eyes on, or null when it is simply where they are going.
 *
 * Every answer here is resolved state the engine already committed to -- the chase,
 * the marks, the carrier. Nothing is decided and nothing is advanced; this only says
 * which of them an athlete is looking at.
 */
const attentionOf = (s: MatchState, p: PlayerLive, ball: Vec2 | null): Vec2 | null => {
	if (!p.onPitch || p.mode === "gate" || p.mode === "procedure" || p.transition) return null;
	if (p.mode === "ball") return ball;
	const carrier = s.ball.kind === "held" ? player(s, s.ball.by) : null;
	if (carrier?.id === p.id) return null;
	// Attackers off the ball are running routes, not watching: the rig gives everyone a
	// look at the play through the head alone, and turning their whole body onto the
	// ball would have the shelf running its cuts sideways. Read off the carrier where
	// there is one and off the possession record otherwise, because a strip separates
	// the two for a beat.
	if (carrier ? carrier.side === p.side : s.possession.side === p.side) return null;
	// The Warden owns the axis and the ball is the only thing that comes down it.
	if (p.isWarden) return carrier?.pos ?? ball;
	// A marker watches his man; the man is where the ball is going to be.
	const marked = p.slot ? s.teams[p.side].marks[p.slot] : undefined;
	if (marked) {
		const m = player(s, marked);
		if (m.onPitch) return m.pos;
	}
	return carrier?.pos ?? ball;
};

const facingOf = (s: MatchState, p: PlayerLive, ball: Vec2 | null): number => {
	const action = actionOf(s, p);
	if (s.ball.kind === "flight" && s.ball.by === p.id && (action === "pass" || action === "wallPass" || action === "shot")) {
		const leg = s.ball.trajectory?.[0];
		const from = leg?.from ?? s.ball.from;
		const to = leg?.to ?? s.ball.to;
		return toPolar({ x: to.x - from.x, y: to.y - from.y }).bearing;
	}
	const travel = toPolar(hypot(p.vel.x, p.vel.y) > 0.1 ? p.vel : { x: -p.pos.x, y: -p.pos.y }).bearing;
	const at = attentionOf(s, p, ball);
	if (!at) return travel;
	const dx = at.x - p.pos.x;
	const dy = at.y - p.pos.y;
	// Standing on top of what you are watching gives no bearing worth holding: it sweeps
	// the whole compass in a step, and a body that followed it would spin.
	if (hypot(dx, dy) < 0.6) return travel;
	const watch = toPolar({ x: dx, y: dy }).bearing;
	const off = signedDelta(watch, travel);
	const speed = hypot(p.vel.x, p.vel.y);
	// How far off their own line the athlete may still be looking. Everything at a walk;
	// at pace, only as far as the travel across the chest stays inside what a slide
	// carries; and once they are running, nothing -- a defender beaten for pace turns
	// and races for the ground rather than holding an angle they have already lost.
	//
	// This is a clamp on the angle and not a blend toward the travel, because the travel
	// across a chest is not monotonic in that angle: rotating a backpedal toward its own
	// line takes it through square, where the whole of the speed is across the body. The
	// first shape of this rule did exactly that, and produced the one thing it existed to
	// prevent -- a five-metre-a-second slide -- out of a perfectly ordinary retreat.
	const slide = (Math.asin(Math.min(1, SLIDE_ACROSS / Math.max(speed, 1e-6))) * 180) / Math.PI;
	const limit = 180 + (slide - 180) * ramp(speed, GIVE_GROUND, TURN_AND_RUN);
	return wrapDeg(travel - Math.max(-limit, Math.min(limit, off)));
};

export const snapshotOf = (s: MatchState): MatchSnapshot => {
	const b = s.ball;
	const sampled = sampleBall(s);
	const play = playOf(s);
	return {
		t: s.t, elapsedSec: s.elapsedSec, phase: s.phase,
		turn: s.turn, clock: s.clock, heading: s.heading,
		direction: s.dir === 1 ? "cw" : "ccw",
		score: { home: s.score[0], away: s.score[1] },
		ball: {
			kind: b.kind, ...sampled, pos: sampled.pos ? { ...sampled.pos } : null,
			velocity: { ...sampled.velocity }, carrier: b.kind === "held" ? b.by : null,
			gather: b.kind === "held" && b.gather ? structuredClone(b.gather) : null,
			flight: b.kind === "flight" ? structuredClone({
				purpose: b.purpose, by: b.by, intended: b.intended, releaseT: b.releaseT, arriveT: b.arriveT,
				// When each athlete's hand may start moving toward this ball -- their own
				// reaction time, which the engine computes at the release and reads back when
				// the contact resolves. The presentation needs it for the same reason the
				// resolver does: an arm that starts before the athlete has read the ball is
				// a body that knew, and an arm that starts at the touch is one that did not
				// react at all. The presentation reads this resolved reaction time.
				...(b.hands ? { hands: { ...b.hands } } : {}),
				...(b.timeBase ? { timeBase: b.timeBase } : {}), ...(b.trajectory ? { trajectory: b.trajectory } : {}),
				...(b.touch ? { touch: b.touch } : {}),
				...(b.releasePlay ? { releasePlay: b.releasePlay } : {}),
			}) : null,
		},
		players: [...s.players.values()].map((p) => {
			const duty = dutyOf(s, p, play);
			return {
				id: p.id, side: p.side, pos: { ...p.pos }, vel: { ...p.vel },
				onPitch: p.onPitch, visible: p.onPitch || p.transition !== undefined, isWarden: p.isWarden, mode: p.mode,
				facing: facingOf(s, p, sampled.pos),
				action: duty.action,
				engage: duty.engage,
				lift: leapHeightAt(p, s.t),
				fatigue: p.fatigue,
			};
		}),
	};
};
