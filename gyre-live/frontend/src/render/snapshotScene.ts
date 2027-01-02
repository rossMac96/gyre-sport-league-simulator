import * as THREE from "three";
import type { MatchSnapshot } from "../wire/types";
import { AthleteProxy } from "./athletes";
import { BallView } from "./ball";
import { KeepView } from "./keep";
import { PitchView } from "./venue";

// There was no snapshot-driven scene before this module. It owns presentation
// objects only: every transform is copied from a resolved MatchSnapshot, with
// no prediction, interpolation, movement, physics, or match clock.
export class SnapshotScene {
	readonly group = new THREE.Group();
	readonly pitch = new PitchView();
	readonly ball = new BallView();
	readonly keep = new KeepView();
	readonly playerViews = new Map<string, AthleteProxy>();

	constructor() {
		this.group.name = "resolved-snapshot";
		this.group.visible = false;
		this.group.add(this.pitch.group, this.keep.group, this.ball.group);
	}

	update(snapshot: MatchSnapshot): void {
		this.group.visible = true;
		const present = new Set<string>();
		for (const player of snapshot.players) {
			present.add(player.id);
			let view = this.playerViews.get(player.id);
			if (view === undefined) {
				view = new AthleteProxy(player.id, player.team_id);
				this.playerViews.set(player.id, view);
				this.group.add(view.group);
			}
			view.update(player);
		}
		for (const [id, view] of this.playerViews) {
			if (!present.has(id)) {
				this.group.remove(view.group);
				view.dispose();
				this.playerViews.delete(id);
			}
		}
		this.ball.update(snapshot.ball);
		this.keep.update(snapshot.keep);
		// Event and active-action text stays in SessionHud. It is resolved cue
		// text, not a claim that a pass, shot, or score has happened.
	}
}
