import type { Era } from "../eras";
import type { HardwareId } from "../hardwareProfiles";

/** Terminal commands as plain functions, so each one can be tested without a terminal. */

const BOLT = [
  "        ______", "       /     /", "      /     /", "     /     /___", "    /         /", "   /____     /", "       /    /", "      /   /", "     /  /", "    / /", "   //", "   /",
];
export type Visitor = { width: number; height: number; threads?: number; uptime: number };

/** The machines are the real ones on the desk. The last lines are the visitor's own. */
export function fastfetch(era: Era, visitor: Visitor) {
  const minutes = Math.floor(visitor.uptime / 60_000), rows = [
    "guest@storm", "-----------",
    `OS       ${era.os} (${era.year})`,
    "GPU      RTX 5090, full-cover water block",
    "Cooling  Hardline loop, two 360 mm radiators",
    "Laptop   MacBook Pro, M1 Max",
    "Homelab  Mac Studio and a mini PC",
    "Display  Curved ultrawide",
    `You      ${visitor.width} x ${visitor.height}${visitor.threads ? `, ${visitor.threads} threads` : ""}`,
    `Uptime   ${minutes ? `${minutes} min` : "less than a minute"} on this page`,
  ];
  return rows.map((row, i) => `${BOLT[i].padEnd(18)}${row}`).concat(BOLT.slice(rows.length)).join("\n");
}

const ERA_WORDS: Record<string, HardwareId> = {
  classic: "classic", mac: "classic", i: "classic", laptop: "laptop", ii: "laptop",
  workstation: "rgb", rgb: "rgb", rtx: "rgb", now: "rgb", present: "rgb", today: "rgb", iii: "rgb",
  glasses: "spatial", spatial: "spatial", future: "spatial", iv: "spatial",
};
/** Which generation a year (or a name) lands in. */
export function eraForYear(input: string): { id: HardwareId; year?: number } | null {
  const word = input.trim().toLowerCase();
  if (Object.hasOwn(ERA_WORDS, word)) return { id: ERA_WORDS[word] };
  if (!/^\d{1,4}$/.test(word) || +word < 1) return null;
  const year = +word;
  return { year, id: year < 1994 ? "classic" : year < 2016 ? "laptop" : year < 2028 ? "rgb" : "spatial" };
}
