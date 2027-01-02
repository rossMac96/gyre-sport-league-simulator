/**
 * Snapshot-driven presentation motion for the baked athlete rig.
 *
 * The old film Motion class looks ahead through a precomputed match. That is
 * deliberately not reused here: this class only observes resolved snapshots.
 * Gait phase advances from resolved velocity and simulation time, while action
 * clips are cued by resolved events. No wall clock, renderer, or simulation RNG
 * is involved.
 */
import type { AthleteAsset, Clip } from "./asset";
import { hash } from "./look";
import {
	B,
	BONES,
	blendPose,
	sampleClip,
	type Rig,
	type V3,
} from "./rig";
import type {
	MatchEvent,
	MatchSnapshot,
	PlayerState,
} from "../wire/types";

const clamp = (value: number, low = 0, high = 1): number =>
	Math.max(low, Math.min(high, value));

const smooth = (low: number, high: number, value: number): number => {
	const t = clamp((value - low) / (high - low));
	return t * t * (3 - 2 * t);
};

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const angleDelta = (from: number, to: number): number => {
	const d = (to - from + Math.PI) % (Math.PI * 2);
	return (d < 0 ? d + Math.PI * 2 : d) - Math.PI;
};

export interface GaitWeights {
	walk: number;
	jog: number;
	sprint: number;
}

/** Speed bands mirror the resolved prototype's walking/carrying/running range. */
export function gaitWeights(speed: number): GaitWeights {
	const v = Math.max(0, speed);
	return {
		walk: smooth(0.15, 1.1, v),
		jog: smooth(1.7, 3.1, v),
		sprint: smooth(4.4, 6, v),
	};
}

type CueKind = "throw" | "catch" | "celebrate" | "hit";

interface Cue {
	kind: CueKind;
	at: number;
}

interface Overlay {
	cue: Cue;
	clip: Clip;
	weight: number;
	offset: number;
}

const REQUIRED_CLIPS = [
	"Idle_Loop",
	"Walk_Loop",
	"Jog_Fwd_Loop",
	"Sprint_Loop",
	"Crouch_Idle_Loop",
	"OverhandThrow",
	"PickUp_Table",
	"Hit_Chest",
	"Yes",
] as const;

function requiredClip(asset: AthleteAsset, name: string): Clip {
	const clip = asset.clips[name];
	if (clip === undefined) {
		throw new Error(`The baked athlete is missing the ${name} animation clip.`);
	}
	return clip;
}

function eventKey(event: MatchEvent, index: number): string {
	return `${event.tick}:${index}:${event.kind}:${event.player_id}`;
}

/**
 * One athlete's presentation state. The rig is local to the athlete group;
 * SnapshotScene supplies the resolved world transform separately.
 */
export class LiveMotion {
	readonly rig: Rig;
	private readonly asset: AthleteAsset;
	private readonly playerId: string;
	private readonly phaseOffset: number;
	private readonly tmp = new Float64Array(BONES * 4);
	private readonly seenEvents = new Set<string>();
	private readonly cues: Cue[] = [];
	private lastTick = 0;
	private lastTime: number | null = null;
	private phase = 0;
	private heading: number | null = null;

	constructor(asset: AthleteAsset, rig: Rig, playerId: string) {
		this.asset = asset;
		this.rig = rig;
		this.playerId = playerId;
		this.phaseOffset = (hash(playerId) % 1000) / 1000 * 7;
		for (const name of REQUIRED_CLIPS) requiredClip(asset, name);
	}

	/** Advance only presentation phase, using resolved simulation deltas. */
	update(player: PlayerState, snapshot: MatchSnapshot): number {
		if (snapshot.tick < this.lastTick || (this.lastTime !== null && snapshot.time_s < this.lastTime)) {
			this.resetTimeline(snapshot.time_s);
		}
		this.observeEvents(snapshot.events, player.team_id);

		const speed = Math.hypot(player.velocity.x, player.velocity.y);
		const dt = this.lastTime === null ? 0 : Math.max(0, snapshot.time_s - this.lastTime);
		if (dt > 0) this.phase += speed * dt / 2.6;
		this.lastTick = snapshot.tick;
		this.lastTime = snapshot.time_s;

		const targetHeading = this.headingTarget(player, snapshot, speed);
		if (this.heading === null) {
			this.heading = targetHeading;
		} else if (dt > 0) {
			const blend = dt > 0.25 ? 1 : 1 - Math.exp(-12 * dt);
			this.heading += angleDelta(this.heading, targetHeading) * blend;
		}
		this.pose(player, snapshot, speed);
		return this.heading;
	}

	private resetTimeline(time: number): void {
		this.seenEvents.clear();
		this.cues.length = 0;
		this.lastTime = time;
		this.lastTick = 0;
		this.phase = 0;
		this.heading = null;
	}

	private observeEvents(events: readonly MatchEvent[], teamId: string): void {
		events.forEach((event, index) => {
			const key = eventKey(event, index);
			if (this.seenEvents.has(key)) return;
			this.seenEvents.add(key);
			const mine = event.player_id === this.playerId;
			const myTeam = event.team_id === teamId;
			if (event.kind === "pass" || event.kind === "shot") {
				if (mine) this.cues.push({ kind: "throw", at: event.time_s });
			} else if (event.kind === "catch") {
				if (mine) this.cues.push({ kind: "catch", at: event.time_s });
			} else if (event.kind === "score" && (mine || myTeam)) {
				this.cues.push({ kind: "celebrate", at: event.time_s });
			} else if (event.kind === "foul" && mine) {
				this.cues.push({ kind: "hit", at: event.time_s });
			}
		});
		// Keep only cues that can still affect a resolved pose.
		const now = this.lastTime ?? 0;
		for (let i = this.cues.length - 1; i >= 0; i--) {
			const cue = this.cues[i]!;
			if (cue !== undefined && now - cue.at > 4) this.cues.splice(i, 1);
		}
	}

	private headingTarget(player: PlayerState, snapshot: MatchSnapshot, speed: number): number {
		if (speed > 0.2) return Math.atan2(player.velocity.x, -player.velocity.y);
		const action = player.active_action;
		if (action?.kind === "carry" || action?.kind === "shot") {
			return Math.atan2(action.target.x - player.position.x, -(action.target.y - player.position.y));
		}
		const carrier = snapshot.ball.carrier_id === player.id;
		const focus = carrier ? snapshot.keep.position : snapshot.ball.position;
		const dx = focus.x - player.position.x;
		const dy = focus.y - player.position.y;
		if (Math.hypot(dx, dy) > 0.2) return Math.atan2(dx, -dy);
		return this.heading ?? (player.team_id === "home" ? 0 : Math.PI);
	}

	private overlay(player: PlayerState, snapshot: MatchSnapshot): Overlay | null {
		const action = player.active_action;
		if ((action?.kind === "pass" || action?.kind === "shot") &&
			!this.cues.some((cue) => cue.kind === "throw" && snapshot.time_s - cue.at < 2)) {
			// The commitment is resolved before release. Show a restrained wind-up
			// without claiming that the ball has already been released.
			return {
				cue: { kind: "throw", at: snapshot.time_s },
				clip: requiredClip(this.asset, "OverhandThrow"),
				weight: 0.32,
				offset: 0.18,
			};
		}

		let selected: Cue | null = null;
		for (let i = this.cues.length - 1; i >= 0; i--) {
			const cue = this.cues[i]!;
			if (cue !== undefined && snapshot.time_s >= cue.at) {
				selected = cue;
				break;
			}
		}
		if (selected === null) return null;
		const name = selected.kind === "throw" ? "OverhandThrow"
			: selected.kind === "catch" ? "PickUp_Table"
				: selected.kind === "hit" ? "Hit_Chest" : "Yes";
		const clip = requiredClip(this.asset, name);
		const elapsed = snapshot.time_s - selected.at;
		if (elapsed > clip.dur) return null;
		const weight = smooth(-0.04, 0.10, elapsed) * smooth(0, 0.22, clip.dur - elapsed);
		return {
			cue: selected,
			clip,
			weight,
			// Release is part-way through the baked throw, rather than its first
			// idle frame. The cue itself is still a past, resolved event.
			offset: selected.kind === "throw" ? 0.28 : 0,
		};
	}

	private pose(player: PlayerState, snapshot: MatchSnapshot, speed: number): void {
		const rig = this.rig;
		rig.reset();
		const idle = requiredClip(this.asset, "Idle_Loop");
		const idleOffset = sampleClip(idle, snapshot.time_s + this.phaseOffset, true, rig.q);
		let bob = idleOffset[1]! * 0.15;
		const weights = gaitWeights(speed);
		const gait = (name: string, weight: number, rise: number): void => {
			if (weight <= 0.001) return;
			const clip = requiredClip(this.asset, name);
			const offset = sampleClip(clip, this.phase * clip.dur + this.phaseOffset, true, this.tmp);
			blendPose(rig.q, this.tmp, weight);
			bob = mix(bob, offset[1]! * rise, weight);
		};
		gait("Walk_Loop", weights.walk, 0.7);
		gait("Jog_Fwd_Loop", weights.jog, 0.34);
		gait("Sprint_Loop", weights.sprint, 0.5);

		const carrier = snapshot.ball.carrier_id === player.id;
		const ready = !carrier && speed < 1.5 ? 0.24 : 0;
		if (ready > 0) {
			const crouch = requiredClip(this.asset, "Crouch_Idle_Loop");
			const offset = sampleClip(crouch, snapshot.time_s * 0.9 + this.phaseOffset, true, this.tmp);
			blendPose(rig.q, this.tmp, ready);
			bob = mix(bob, offset[1]! * 0.5, ready);
		}

		const overlay = this.overlay(player, snapshot);
		if (overlay !== null && overlay.weight > 0.001) {
			const offset = sampleClip(overlay.clip, snapshot.time_s - overlay.cue.at + overlay.offset, false, this.tmp);
			blendPose(rig.q, this.tmp, overlay.weight);
			bob = mix(bob, offset[1]!, overlay.weight);
		}

		rig.p[0] = 0;
		rig.p[2] = 0;
		rig.p[1] = rig.hipHeight * (1 + bob);
		rig.fk();
		this.plantFeet();

		// Reach only toward the ball's current resolved position. In particular,
		// this does not use a flight endpoint or predict a future catch.
		if (overlay?.cue.kind !== "throw") this.reachForBall(player, snapshot, carrier);
	}

	private plantFeet(): void {
		const rig = this.rig;
		const left = rig.getP(B.footL);
		const right = rig.getP(B.footR);
		const correction = rig.ankle - Math.min(left[1]!, right[1]!);
		if (!Number.isFinite(correction)) return;
		rig.p[1] = rig.p[1]! + clamp(correction, -0.25, 0.25);
		rig.fk();
	}

	private reachForBall(player: PlayerState, snapshot: MatchSnapshot, carrier: boolean): void {
		const ball = snapshot.ball.position;
		const dx = ball.x - player.position.x;
		const dy = ball.y - player.position.y;
		const horizontal = Math.hypot(dx, dy);
		if (horizontal > 1.35 || ball.z < 0.2 || ball.z > 2.4) return;
		if (!carrier && snapshot.ball.state === "held") return;
		const yaw = this.heading ?? 0;
		const cos = Math.cos(yaw);
		const sin = Math.sin(yaw);
		// Inverse of the athlete group's Y rotation after pitch->Three conversion.
		const local: V3 = [cos * dx + sin * dy, ball.z, sin * dx - cos * dy];
		const weight = carrier ? 0.82 : 0.62;
		this.rig.arm(0, [local[0]! + 0.10, local[1]!, local[2]!], [0.7, -0.75, -0.35], [0, 0, 1], weight);
		this.rig.arm(1, [local[0]! - 0.10, local[1]!, local[2]!], [-0.7, -0.75, -0.35], [0, 0, 1], weight);
	}
}
