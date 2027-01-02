import { describe, expect, it } from "vitest";
import { formatMatchEvent, formatPossession } from "../src/ui/hud";
import type { MatchEvent, PossessionState } from "../src/wire/types";

const eventBase: MatchEvent = {
	kind: "action_completed",
	tick: 7,
	time_s: 0.14,
	player_id: "home-1",
	action: null,
	detail: null,
	team_id: null,
	points: null,
	outcome: null,
	target_player_id: null,
	cause: null,
};

describe("HUD resolved presentation", () => {
	it("shows score-event metadata without deriving anything else", () => {
		const text = formatMatchEvent({
			...eventBase,
			kind: "score",
			detail: "window crossing",
			team_id: "home",
			points: 2,
			outcome: "goal",
			target_player_id: "home-2",
			cause: "resolved cross",
		});

		expect(text).toBe(
			"score: home-1 / team home / 2 points / outcome: goal / target: home-2 / cause: resolved cross / window crossing",
		);
	});

	it("does not invent an outcome when the resolved event has none", () => {
		const text = formatMatchEvent({ ...eventBase, kind: "shot_miss" });
		expect(text).toBe("shot_miss: home-1");
		expect(text).not.toContain("outcome:");
	});

	it("shows remaining and elapsed/taken possession resources", () => {
		const possession: PossessionState = {
			player_id: "home-1",
			seconds_remaining: 2.5,
			steps_remaining: 1,
			seconds_elapsed: 1.5,
			steps_taken: 3,
		};
		expect(formatPossession(possession)).toBe(
			"home-1 (remaining 2.50s / 1 steps; elapsed 1.50s / 3 steps taken)",
		);
		expect(formatPossession(null)).toBe("None");
	});
});
