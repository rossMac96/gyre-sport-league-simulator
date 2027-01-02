import "./styles.css";
import { SnapshotClient } from "./client/snapshotClient";
import { backendWebSocketUrl, sameOriginWebSocketUrl } from "./client/url";
import { createSessionHud } from "./ui/hud";

// The Python service remains authoritative. This page only observes resolved
// snapshots and sends session controls; sequence 3 adds the resolved scene.
const root = document.querySelector<HTMLDivElement>("#app");

if (root !== null) {
	const hud = createSessionHud(root);
	try {
		const explicitBackendUrl = import.meta.env.VITE_GYRE_LIVE_BACKEND_URL?.trim();
		const socketUrl = explicitBackendUrl
			? backendWebSocketUrl(explicitBackendUrl)
			: sameOriginWebSocketUrl(window.location);
		const client = new SnapshotClient({
			url: socketUrl,
			onSnapshot: (snapshot) => hud.update(snapshot),
			onConnectionChange: (state) => hud.setConnection(state),
			onError: (message) => hud.setError(message),
		});
		hud.bindControls((command) => {
			client.sendCommand(command);
		});
		client.connect();
	} catch (error) {
		hud.setConnection("error");
		hud.setError(error instanceof Error ? error.message : "Could not start Gyre Live");
	}
}
