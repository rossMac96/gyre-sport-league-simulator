import * as THREE from "three";
import type { PlayerState } from "../wire/types";
import { pitchToThree } from "./coordinates";

const TEAM_COLORS: Readonly<Record<string, string>> = {
	home: "#35a7e8",
	away: "#ef7d45",
};

function teamColor(teamId: string): string {
	return TEAM_COLORS[teamId] ?? "#a78bfa";
}

// The full skeletal squad imports assets and film-oriented motion code. These
// simple body/head/limb proxies are deliberately local and snapshot-driven.
export class AthleteProxy {
	readonly group = new THREE.Group();
	private readonly kit: THREE.MeshStandardMaterial;
	private readonly ring: THREE.MeshBasicMaterial;
	private teamId: string;

	constructor(playerId: string, teamId: string) {
		this.teamId = teamId;
		this.group.name = playerId;
		this.group.userData.playerId = playerId;
		this.kit = new THREE.MeshStandardMaterial({ color: teamColor(teamId), roughness: 0.65 });
		this.ring = new THREE.MeshBasicMaterial({ color: teamColor(teamId), side: THREE.DoubleSide });
		const skin = new THREE.MeshStandardMaterial({ color: "#c88f6a", roughness: 0.8 });
		const shorts = new THREE.MeshStandardMaterial({ color: "#202a35", roughness: 0.8 });
		const add = (
			geometry: THREE.BufferGeometry,
			material: THREE.Material,
			x: number,
			y: number,
			z: number,
		): THREE.Mesh => {
			const mesh = new THREE.Mesh(geometry, material);
			mesh.position.set(x, y, z);
			this.group.add(mesh);
			return mesh;
		};
		add(new THREE.CapsuleGeometry(0.25, 0.65, 4, 8), this.kit, 0, 1.05, 0);
		add(new THREE.SphereGeometry(0.22, 16, 12), skin, 0, 1.78, 0);
		for (const side of [-1, 1] as const) {
			add(new THREE.CylinderGeometry(0.085, 0.11, 0.65, 8), shorts, side * 0.14, 0.35, 0);
			const arm = add(new THREE.CylinderGeometry(0.07, 0.09, 0.65, 8), this.kit, side * 0.36, 1.05, 0);
			arm.rotation.z = side * 0.18;
		}
		const footRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 24), this.ring);
		footRing.geometry.rotateX(-Math.PI / 2);
		footRing.position.y = 0.012;
		this.group.add(footRing);
	}

	update(player: PlayerState): void {
		if (player.team_id !== this.teamId) {
			this.teamId = player.team_id;
			this.kit.color.set(teamColor(player.team_id));
			this.ring.color.set(teamColor(player.team_id));
		}
		this.group.position.set(...pitchToThree(player.position));
		this.group.visible = player.on_pitch;
	}

	dispose(): void {
		const geometries = new Set<THREE.BufferGeometry>();
		const materials = new Set<THREE.Material>();
		this.group.traverse((object) => {
			if (!(object instanceof THREE.Mesh)) {
				return;
			}
			geometries.add(object.geometry);
			if (Array.isArray(object.material)) {
				for (const material of object.material) {
					materials.add(material);
				}
			} else {
				materials.add(object.material);
			}
		});
		for (const geometry of geometries) {
			geometry.dispose();
		}
		for (const material of materials) {
			material.dispose();
		}
	}
}
