import * as THREE from "three";
import type { AthleteAsset } from "../athlete/asset";
import { MAX_ROWS, Squad } from "../athlete/squad";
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
	readonly squad: Squad;
	readonly playerViews = new Map<string, AthleteProxy>();
	private nextRow = 0;
	private readonly freeRows: number[] = [];

	constructor(private readonly asset: AthleteAsset) {
		this.group.name = "resolved-snapshot";
		this.group.visible = false;
		this.squad = new Squad(asset);
		this.group.add(this.pitch.group, this.keep.group, this.ball.group, this.squad.group);
	}

	update(snapshot: MatchSnapshot): void {
		this.group.visible = true;
		const present = new Set<string>();
		const drawn: number[] = [];
		for (const player of snapshot.players) {
			present.add(player.id);
			let view = this.playerViews.get(player.id);
			if (view === undefined) {
				const row = this.allocateRow();
				view = new AthleteProxy(this.asset, player.id, player.team_id, this.squad, row);
				this.playerViews.set(player.id, view);
				// Keep the per-athlete transform handle in the scene graph. The
				// actual skinned meshes are drawn by the shared squad below.
				this.group.add(view.group);
			}
			view.update(player, snapshot);
			if (player.on_pitch) drawn.push(view.row);
		}
		for (const [id, view] of this.playerViews) {
			if (!present.has(id)) {
				this.group.remove(view.group);
				this.freeRows.push(view.row);
				this.playerViews.delete(id);
			}
		}
		this.squad.commit(drawn, () => 1);
		this.ball.update(snapshot.ball);
		this.keep.update(snapshot.keep);
		// Event and active-action text stays in SessionHud. It is resolved cue
		// text, not a claim that a pass, shot, or score has happened.
	}

	dispose(): void {
		for (const view of this.playerViews.values()) this.group.remove(view.group);
		this.playerViews.clear();
		this.squad.dispose();
	}

	private allocateRow(): number {
		const row = this.freeRows.pop() ?? this.nextRow;
		if (row >= MAX_ROWS) throw new Error(`The live squad supports at most ${MAX_ROWS} athletes.`);
		if (row === this.nextRow) this.nextRow += 1;
		return row;
	}
}
