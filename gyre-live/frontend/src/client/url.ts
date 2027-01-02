export interface WebSocketLocation {
	href: string;
	protocol: string;
}

/** Use the viewer's own origin unless a backend URL was explicitly supplied. */
export function sameOriginWebSocketUrl(location: WebSocketLocation): string {
	const url = new URL("/ws", location.href);
	url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
	return url.toString();
}

/**
 * Accept either a backend base URL (http/https) or a complete WebSocket URL.
 * A base URL addresses the backend's /ws endpoint; an explicit /ws path is
 * preserved for local debugging.
 */
export function backendWebSocketUrl(backendUrl: string): string {
	const url = new URL(backendUrl);
	if (url.protocol === "http:" || url.protocol === "https:") {
		url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
		url.pathname = "/ws";
	} else if (url.protocol === "ws:" || url.protocol === "wss:") {
		if (url.pathname === "" || url.pathname === "/") {
			url.pathname = "/ws";
		}
	} else {
		throw new Error("Backend URL must use http, https, ws, or wss");
	}
	return url.toString();
}
