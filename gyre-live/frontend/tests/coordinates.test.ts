import { describe, expect, it } from "vitest";
import { pitchToThree } from "../src/render/coordinates";

describe("pitchToThree", () => {
	it("converts height-on-z pitch coordinates to height-on-y Three.js coordinates", () => {
		expect(pitchToThree({ x: 2, y: 3, z: 4 })).toEqual([2, 4, -3]);
	});

	it("uses the supplied height for flat player and Keep positions", () => {
		expect(pitchToThree({ x: -1, y: 2 }, 1.5)).toEqual([-1, 1.5, -2]);
		expect(pitchToThree({ x: 0, y: 1 })).toEqual([0, 0, -1]);
	});

	it("preserves the origin and reverses the pitch y axis", () => {
		expect(pitchToThree({ x: 0, y: 0, z: 0 })).toEqual([0, 0, -0]);
		expect(pitchToThree({ x: 1, y: -2, z: 3 })).toEqual([1, 3, 2]);
	});
});
