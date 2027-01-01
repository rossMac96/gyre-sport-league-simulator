/** The hall's eight sponsors as the LED kit wants them: a mark, a face, three colours, and the way their spot moves. All invented. */
import type { Sponsor } from "./kit/art.js";

export const SPONSORS: readonly Sponsor[] = [
	{ word: "SKERRY LINES", bg: "#0e3f6e", fg: "#f3f5f4", accent: "#7fd0ff", mark: "S", icon: "ferry", font: "syncopate", tag: "NINE ISLANDS  ONE TICKET", id: "chrome" },
	{ word: "Pellworth Tea", bg: "#5a121d", fg: "#ffe9c4", accent: "#e8a13c", mark: "P", icon: "sun", font: "pacifico", tag: "STRONG SINCE THE SECOND POT", id: "glint" },
	{ word: "NORTHMARK RAIL", bg: "#15202a", fg: "#f2c230", accent: "#ffffff", mark: "N", icon: "bridge", font: "michroma", tag: "ON THE HOUR  EVERY HOUR", id: "streaks" },
	{ word: "TARN AND VALE", bg: "#0f3b2c", fg: "#eaf6df", accent: "#8fd45a", mark: "T", icon: "waves", font: "cinzel", tag: "BOOTS FOR BAD WEATHER", id: "particles" },
	{ word: "QUILLON TYRES", bg: "#0e1013", fg: "#f4f4f0", accent: "#ff5a1f", mark: "Q", icon: "tyre", font: "racing", tag: "TURN AFTER TURN AFTER TURN", id: "slam" },
	{ word: "HALDEN PAINT", bg: "#a33c0c", fg: "#fff3e4", accent: "#ffd23f", mark: "H", icon: "prism", font: "righteous", tag: "ONE COAT  SIXTY COLOURS", id: "hex" },
	{ word: "LODESTAR RADIO", bg: "#0b1440", fg: "#7fb4ff", accent: "#ff5fa8", mark: "L", icon: "orbit", font: "monoton", tag: "ALL SEVENS  ALL SEASON", id: "neon" },
	{ word: "MORROW TOOLS", bg: "#1b1d1f", fg: "#ffdf3a", accent: "#e23a2e", mark: "M", icon: "bolt", font: "stencil", tag: "MEASURE ONCE", id: "flap" },
];
