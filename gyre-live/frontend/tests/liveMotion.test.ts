import { describe, expect, it } from "vitest";
import { LiveMotion, gaitWeights } from "../src/athlete/liveMotion";
import { Rig } from "../src/athlete/rig";
import type { MatchEvent, MatchSnapshot, PlayerState } from "../src/wire/types";
import { loadAthleteAsset } from "./athleteAsset";

const asset = loadAthleteAsset();

function player(id = "home-1"): PlayerState {
	return {
		id,
		team_id: id.startsWith("home") ? "home" : "away",
		position: { x: 1, y: 2 },
		velocity: { x: 0, y: 0 },
		on_pitch: true,
		active_action: null,
	};
}

function snapshot(): MatchSnapshot {
	return {
		tick: 0,
		time_s: 0,
		status: "running",
		speed: 1,
		players: [player(), player("away-1")],
		ball: {
			position: { x: 1, y: 2, z: 1.7 },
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
			heading_deg: 0,
			window_half_angle_deg: 30,
			angular_velocity_deg_s: 6,
		},
		score: { home: 0, away: 0 },
		possession: null,
		events: [],
	};
}

function motionFor(id = "home-1"): { motion: LiveMotion; rig: Rig } {
	const rig = new Rig(asset, 0.5, 1);
	return { motion: new LiveMotion(asset, rig, id), rig };
}

function event(kind: MatchEvent["kind"], time_s: number): MatchEvent {
	return {
		kind,
		tick: Math.round(time_s * 50),
		time_s,
		player_id: "home-1",
		action: null,
		detail: null,
		team_id: "home",
		points: null,
		outcome: null,
		target_player_id: null,
		cause: null,
	};
}

describe("baked live athlete motion", () => {
	it("loads the baked skeleton and required animation clips", () => {
		expect(asset.bones).toHaveLength(28);
		for (const name of ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "OverhandThrow", "PickUp_Table"]) {
			expect(asset.clips[name]).toBeDefined();
		}
	});

	it("does not advance presentation phase when a resolved snapshot is repeated", () => {
		const { motion, rig } = motionFor();
		const current = snapshot();
		current.players[0]!.velocity = { x: 3, y: 0 };
		motion.update(current.players[0]!, current);
		const first = Array.from(rig.q);
		current.status = "paused";
		motion.update(current.players[0]!, current);
		expect(Array.from(rig.q)).toEqual(first);
		expect(Array.from(rig.p).every(Number.isFinite)).toBe(true);
	});

	it("advances gait from resolved time and velocity", () => {
		const { motion, rig } = motionFor();
		const current = snapshot();
		current.players[0]!.velocity = { x: 4, y: 0 };
		motion.update(current.players[0]!, current);
		const first = Array.from(rig.q);
		current.tick = 25;
		current.time_s = 0.5;
		motion.update(current.players[0]!, current);
		expect(Array.from(rig.q)).not.toEqual(first);
		expect(Array.from(rig.q).every(Number.isFinite)).toBe(true);
		expect(gaitWeights(4).jog).toBeGreaterThan(0);
	});

	it("cues a baked throw only after a resolved pass event", () => {
		const plain = motionFor();
		const cued = motionFor();
		const current = snapshot();
		current.tick = 50;
		current.time_s = 1;
		plain.motion.update(current.players[0]!, current);
		current.events = [event("pass", 1)];
		cued.motion.update(current.players[0]!, current);
		expect(Array.from(cued.rig.q)).not.toEqual(Array.from(plain.rig.q));
	});
});
