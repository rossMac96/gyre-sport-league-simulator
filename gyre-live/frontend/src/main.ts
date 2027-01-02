import "./styles.css";
import { SnapshotClient } from "./client/snapshotClient";
import { backendWebSocketUrl, sameOriginWebSocketUrl } from "./client/url";
import { SnapshotScene } from "./render/snapshotScene";
import { Stage } from "./render/stage";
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
	try {
		const snapshotScene = new SnapshotScene();
		const stage = new Stage(sceneHost);
		stage.scene.add(snapshotScene.group);
		const explicitBackendUrl = import.meta.env.VITE_GYRE_LIVE_BACKEND_URL?.trim();
		const socketUrl = explicitBackendUrl
			? backendWebSocketUrl(explicitBackendUrl)
			: sameOriginWebSocketUrl(window.location);
		const client = new SnapshotClient({
			url: socketUrl,
			onSnapshot: (snapshot) => {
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
		stage.render();
		client.connect();
	} catch (error) {
		hud.setConnection("error");
		hud.setError(error instanceof Error ? error.message : "Could not start Gyre Live");
	}
}
