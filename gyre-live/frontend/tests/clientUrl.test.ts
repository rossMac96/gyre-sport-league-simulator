import { describe, expect, it } from "vitest";
import { backendWebSocketUrl, sameOriginWebSocketUrl } from "../src/client/url";

describe("viewer WebSocket URLs", () => {
	it("uses same-origin /ws for HTTP and HTTPS viewers", () => {
		expect(
			sameOriginWebSocketUrl({ href: "http://127.0.0.1:5173/", protocol: "http:" }),
		).toBe("ws://127.0.0.1:5173/ws");
		expect(
			sameOriginWebSocketUrl({ href: "https://live.example/", protocol: "https:" }),
		).toBe("wss://live.example/ws");
	});

	it("accepts an explicit backend base URL or complete WebSocket URL", () => {
		expect(backendWebSocketUrl("http://127.0.0.1:8000")).toBe(
			"ws://127.0.0.1:8000/ws",
		);
		expect(backendWebSocketUrl("https://live.example")).toBe("wss://live.example/ws");
		expect(backendWebSocketUrl("ws://127.0.0.1:8000/ws")).toBe(
			"ws://127.0.0.1:8000/ws",
		);
	});

	it("rejects unsupported explicit URL schemes", () => {
		expect(() => backendWebSocketUrl("file:///tmp/backend")).toThrow(Error);
	});
});
