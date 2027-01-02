import { defineConfig, loadEnv } from "vite";

function proxyTarget(backendUrl: string): string {
	const url = new URL(backendUrl);
	if (url.protocol === "ws:") {
		url.protocol = "http:";
	} else if (url.protocol === "wss:") {
		url.protocol = "https:";
	}
	return url.toString();
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, ".", "");
	const backendUrl =
		env.GYRE_LIVE_BACKEND_URL ||
		env.VITE_GYRE_LIVE_BACKEND_URL ||
		"http://127.0.0.1:8000";
	return {
		server: {
			port: 5173,
			proxy: {
				"/ws": {
					target: proxyTarget(backendUrl),
					ws: true,
					changeOrigin: true,
				},
			},
		},
		build: { target: "es2022" },
	};
});
