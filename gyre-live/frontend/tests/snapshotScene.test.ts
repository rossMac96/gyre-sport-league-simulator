import { describe, expect, it } from "vitest";
import { SnapshotScene } from "../src/render/snapshotScene";
import type { MatchSnapshot, PlayerState } from "../src/wire/types";
import { loadAthleteAsset } from "./athleteAsset";

const athleteAsset = loadAthleteAsset();

function player(id: string, teamId: string, x: number, y: number, onPitch = true): PlayerState {
	return {
		id,
		team_id: teamId,
		position: { x, y },
		velocity: { x: 0, y: 0 },
		on_pitch: onPitch,
		active_action: null,
	};
}

function makeSnapshot(): MatchSnapshot {
	return {
		tick: 0,
		time_s: 0,
		status: "running",
		speed: 1,
		players: [player("home-1", "home", 1, 2), player("away-1", "away", -1, -2)],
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
			window_half_angle_deg: 30,
			angular_velocity_deg_s: 6,
		},
		score: { home: 0, away: 0 },
		possession: {
			player_id: "home-1",
			seconds_remaining: 4,
			steps_remaining: 4,
			seconds_elapsed: 0,
			steps_taken: 0,
		},
		events: [],
	};
}

describe("SnapshotScene", () => {
	it("creates team proxies and copies resolved player and ball positions", () => {
		const scene = new SnapshotScene(athleteAsset);
		expect(scene.group.visible).toBe(false);
		scene.update(makeSnapshot());

		expect(scene.group.visible).toBe(true);
		expect(scene.playerViews.size).toBe(2);
		const home = scene.playerViews.get("home-1");
		const away = scene.playerViews.get("away-1");
		if (home === undefined || away === undefined) {
			throw new Error("expected roster proxies");
		}
		expect(home.group.position.toArray()).toEqual([1, 0, -2]);
		expect(away.group.position.toArray()).toEqual([-1, 0, 2]);
		expect(scene.ball.group.position.toArray()).toEqual([1, 1, -2]);
		expect(home.group.visible).toBe(true);
	});

	it("hides invisible and dead balls without integrating their velocity", () => {
		const scene = new SnapshotScene(athleteAsset);
		const snapshot = makeSnapshot();
		snapshot.ball.visible = false;
		scene.update(snapshot);
		expect(scene.ball.group.visible).toBe(false);
		expect(scene.ball.group.position.toArray()).toEqual([1, 1, -2]);

		snapshot.ball.visible = true;
		snapshot.ball.dead = true;
		scene.update(snapshot);
		expect(scene.ball.group.visible).toBe(false);

		snapshot.ball.dead = false;
		snapshot.ball.position = { x: 3, y: 4, z: 2 };
		snapshot.ball.velocity = { x: 100, y: 100, z: 100 };
		scene.update(snapshot);
		expect(scene.ball.group.visible).toBe(true);
		expect(scene.ball.group.position.toArray()).toEqual([3, 2, -4]);
	});

	it("uses the resolved Keep heading without advancing it locally", () => {
		const scene = new SnapshotScene(athleteAsset);
		const snapshot = makeSnapshot();
		scene.update(snapshot);
		expect(scene.keep.drum.rotation.y).toBeCloseTo(Math.PI / 2);

		snapshot.keep.heading_deg = 0;
		scene.update(snapshot);
		expect(scene.keep.drum.rotation.y).toBeCloseTo(Math.PI);
		expect(scene.keep.drum.rotation.y).not.toBeCloseTo(Math.PI / 2);
	});

	it("hides off-pitch athletes and removes departed roster entries", () => {
		const scene = new SnapshotScene(athleteAsset);
		const snapshot = makeSnapshot();
		scene.update(snapshot);
		const away = snapshot.players[1];
		if (away === undefined) {
			throw new Error("expected away fixture");
		}
		away.on_pitch = false;
		scene.update(snapshot);
		expect(scene.playerViews.get("away-1")?.group.visible).toBe(false);

		snapshot.players = snapshot.players.slice(0, 1);
		scene.update(snapshot);
		expect(scene.playerViews.has("away-1")).toBe(false);
		expect(scene.playerViews.size).toBe(1);
	});
});
