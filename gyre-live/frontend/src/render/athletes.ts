import * as THREE from "three";
import type { AthleteAsset } from "../athlete/asset";
import { hash, lookOf, type Kit, type Look } from "../athlete/look";
import { LiveMotion } from "../athlete/liveMotion";
import { Rig } from "../athlete/rig";
import type { Squad } from "../athlete/squad";
import type { MatchSnapshot, PlayerState } from "../wire/types";
import { pitchToThree } from "./coordinates";

const TEAM_KITS: Readonly<Record<string, Kit>> = {
	home: {
		a: "#35a7e8",
		b: "#f4f6f6",
		shorts: "#202a35",
		socks: "#35a7e8",
		pattern: 0,
		band: "#f4f6f6",
	},
	away: {
		a: "#ef7d45",
		b: "#202a35",
		shorts: "#202a35",
		socks: "#ef7d45",
		pattern: 1,
		band: "#f4f6f6",
	},
};

const FALLBACK_KIT: Kit = {
	a: "#a78bfa",
	b: "#f4f6f6",
	shorts: "#202a35",
	socks: "#a78bfa",
	pattern: 0,
	band: "#f4f6f6",
};

function kitFor(teamId: string): Kit {
	return TEAM_KITS[teamId] ?? FALLBACK_KIT;
}

function lookFor(playerId: string, teamId: string, row: number): Look {
	return lookOf(playerId, 176 + hash(playerId) % 13, kitFor(teamId), row + 1, row);
}

/**
 * One athlete's resolved transform and rig. The meshes live in the scene's
 * shared Squad; this group remains a useful scene-graph/visibility handle and
 * the rig writer applies the same transform to the shared skinning row.
 */
export class AthleteProxy {
	readonly group = new THREE.Group();
	readonly rig: Rig;
	private readonly motion: LiveMotion;
	private teamId: string;

	constructor(asset: AthleteAsset, playerId: string, teamId: string, readonly squad: Squad, readonly row: number) {
		this.teamId = teamId;
		this.group.name = playerId;
		this.group.userData.playerId = playerId;
		const look = lookFor(playerId, teamId, row);
		this.squad.dress(row, look, playerId);
		this.rig = new Rig(asset, look.mix, look.scale);
		this.motion = new LiveMotion(asset, this.rig, playerId);
	}

	update(player: PlayerState, snapshot: MatchSnapshot): void {
		if (player.team_id !== this.teamId) {
			this.teamId = player.team_id;
			this.squad.dress(this.row, lookFor(player.id, this.teamId, this.row), player.id);
		}
		const heading = this.motion.update(player, snapshot);
		const [x, y, z] = pitchToThree(player.position);
		this.group.position.set(x, y, z);
		this.group.rotation.y = heading;
		this.group.visible = player.on_pitch;
		this.rig.write(this.squad.rows, this.squad.boneOffset(this.row), {
			position: [x, y, z],
			yaw: heading,
		});
		this.squad.setBand(this.row, false, 0, player.position.x * 0.8 - player.position.y * 0.6 + 40);
	}
}
