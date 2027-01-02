import "./styles.css";
import { loadAsset } from "./athlete/asset";
import { FreeCameraInput } from "./camera/input";
import { SnapshotClient } from "./client/snapshotClient";
import { backendWebSocketUrl, sameOriginWebSocketUrl } from "./client/url";
import { pitchToThree } from "./render/coordinates";
import type { ThreeCoordinates } from "./render/coordinates";
import { SnapshotScene } from "./render/snapshotScene";
import { Stage } from "./render/stage";
import { createCameraHelp } from "./ui/cameraHelp";
import { createSessionHud } from "./ui/hud";

// The Python service remains authoritative. This page only observes resolved
// snapshots, sends session controls, and draws the resulting presentation scene.
const root = document.querySelector<HTMLDivElement>("#app");

if (root !== null) {
	const sceneHost = document.createElement("div");
	sceneHost.className = "live-scene";
	const hudHost = document.createElement("div");
	hudHost.className = "live-hud";
	root.replaceChildren(sceneHost, hudHost);
	const hud = createSessionHud(hudHost);
	const cameraHelp = createCameraHelp(hudHost);

	void (async () => {
		try {
			// The binary contains the skinned meshes, body blends, skeleton and
			// baked clips. It is a presentation asset, not match data.
			const athleteAsset = await loadAsset("/athlete.bin");
			const snapshotScene = new SnapshotScene(athleteAsset);
			const stage = new Stage(sceneHost);
			stage.scene.add(snapshotScene.group);
			let focusTarget: ThreeCoordinates | null = null;
			const cameraInput = new FreeCameraInput(stage.renderer.domElement, stage.freeCamera, {
				keyboardTarget: window,
				getFocusTarget: () => focusTarget,
				onChange: () => stage.render(),
				onStatus: (message) => cameraHelp.setStatus(message),
			});
			const explicitBackendUrl = import.meta.env.VITE_GYRE_LIVE_BACKEND_URL?.trim();
			const socketUrl = explicitBackendUrl
				? backendWebSocketUrl(explicitBackendUrl)
				: sameOriginWebSocketUrl(window.location);
			const client = new SnapshotClient({
				url: socketUrl,
				onSnapshot: (snapshot) => {
					focusTarget = pitchToThree(snapshot.ball.position);
					hud.update(snapshot);
					snapshotScene.update(snapshot);
					stage.render();
				},
				onConnectionChange: (state) => hud.setConnection(state),
				onError: (message) => hud.setError(message),
			});
			hud.bindControls((command) => {
				client.sendCommand(command);
			});
			window.addEventListener("beforeunload", () => {
				cameraInput.dispose();
				client.close();
				snapshotScene.dispose();
				stage.dispose();
			}, { once: true });
			stage.render();
			client.connect();
		} catch (error) {
			hud.setConnection("error");
			hud.setError(error instanceof Error ? error.message : "Could not start Gyre Live");
		}
	})();
}
