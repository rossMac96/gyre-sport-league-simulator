import { readFileSync } from "node:fs";
import { parseAsset, type AthleteAsset } from "../src/athlete/asset";

/** Load the same public binary that the browser fetches, without a server. */
export function loadAthleteAsset(): AthleteAsset {
	const bytes = readFileSync(new URL("../public/athlete.bin", import.meta.url));
	const buffer = new ArrayBuffer(bytes.byteLength);
	new Uint8Array(buffer).set(bytes);
	return parseAsset(buffer);
}
