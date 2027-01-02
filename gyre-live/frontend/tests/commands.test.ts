import { describe, expect, it } from "vitest";
import { serializeSessionCommand } from "../src/session/commands";

describe("session command serialization", () => {
	it("emits only the canonical backend command shapes", () => {
		expect(serializeSessionCommand({ kind: "pause" })).toBe('{"kind":"pause"}');
		expect(serializeSessionCommand({ kind: "resume" })).toBe('{"kind":"resume"}');
		expect(serializeSessionCommand({ kind: "speed", speed: 1.5 })).toBe(
			'{"kind":"speed","speed":1.5}',
		);
	});

	it("rejects speeds that the backend cannot schedule", () => {
		expect(() => serializeSessionCommand({ kind: "speed", speed: 0 })).toThrow(RangeError);
		expect(() => serializeSessionCommand({ kind: "speed", speed: -1 })).toThrow(RangeError);
		expect(() => serializeSessionCommand({ kind: "speed", speed: Number.NaN })).toThrow(
			RangeError,
		);
		expect(() => serializeSessionCommand({ kind: "speed", speed: Infinity })).toThrow(
			RangeError,
		);
	});
});
