import type { CanonicalSessionCommand } from "../wire/types";

// Commands are serialized at the transport boundary. In particular, the
// backend's set_speed input alias is not emitted by the viewer.
export function serializeSessionCommand(command: CanonicalSessionCommand): string {
	switch (command.kind) {
		case "pause":
			return JSON.stringify({ kind: "pause" });
		case "resume":
			return JSON.stringify({ kind: "resume" });
		case "speed":
			if (!Number.isFinite(command.speed) || command.speed <= 0) {
				throw new RangeError("Session speed must be finite and greater than zero");
			}
			return JSON.stringify({ kind: "speed", speed: command.speed });
	}
}
