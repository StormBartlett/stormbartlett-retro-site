import { EGG_IDS, egg, type EggId } from "../eggs";
import type { Era } from "../eras";
import type { HardwareId } from "../hardwareProfiles";

/** Hidden terminal commands as plain functions, so each one can be tested without a terminal. */

const pad = (text: string, width: number) => text.length > width ? text.slice(0, width) : text.padEnd(width);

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
    "Display  Kogan 1000R ultrawide, 5120 x 2160",
    "Shell    storm-terminal (simulated)",
    `You      ${visitor.width} x ${visitor.height}${visitor.threads ? `, ${visitor.threads} threads` : ""}`,
    `Uptime   ${minutes ? `${minutes} min` : "less than a minute"} on this page`,
  ];
  return rows.map((row, i) => `${pad(BOLT[i] ?? "", 18)}${row}`).join("\n");
}

/** Invented numbers, and it says so. */
export function nvidiaSmi(now = new Date()) {
  const line = "+----------------------------------------------+";
  const card = (index: number, name: string, temp: number, watts: number, limit: number, used: number, total: number, load: number) => [
    `| ${index}  ${pad(name, 24)}${pad(`${temp}C`, 5)}${`${watts}W / ${limit}W`.padStart(12)} |`,
    `|    ${pad(`${used}MiB / ${total}MiB`, 24)}${"".padEnd(5)}${`${load}%`.padStart(12)} |`,
  ];
  return [
    now.toDateString(), line, "| STORM-SMI 610.42                             |", line,
    ...card(0, "GeForce RTX 5090", 47, 561, 575, 31744, 32607, 99), line,
    `| ${pad("PID 1984  falling-sand           8 GiB", 45)}|`, `| ${pad("PID 2026  training              23 GiB", 45)}|`, `| ${pad("PID 0418  desktop              561 MiB", 45)}|`, line,
    "Simulated numbers.",
  ].join("\n");
}

export function cowsay(text: string, width = 34) {
  const lines: string[] = [""];
  for (const word of (text.trim() || "Moo.").slice(0, 400).split(/\s+/)) {
    for (let rest = word; rest;) {
      const current = lines[lines.length - 1], room = width - current.length - (current ? 1 : 0);
      if (rest.length <= room) { lines[lines.length - 1] = current ? `${current} ${rest}` : rest; break; }
      if (current) { lines.push(""); continue; }
      lines[lines.length - 1] = rest.slice(0, width); rest = rest.slice(width); lines.push("");
    }
  }
  if (!lines[lines.length - 1]) lines.pop();
  const size = Math.max(...lines.map(line => line.length)), edge = (i: number) => lines.length === 1 ? "<>" : i === 0 ? "/\\" : i === lines.length - 1 ? "\\/" : "||";
  return [` ${"_".repeat(size + 2)}`, ...lines.map((line, i) => `${edge(i)[0]} ${line.padEnd(size)} ${edge(i)[1]}`), ` ${"-".repeat(size + 2)}`,
    "        \\   ^__^", "         \\  (oo)\\_______", "            (__)\\       )\\/\\", "                ||----w |", "                ||     ||"].join("\n");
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

export function sudo(args: string[]) {
  const request = args.join(" ").toLowerCase();
  if (!request) return "usage: sudo <command>";
  if (/^rm\b/.test(request)) return "rm: this filesystem is read-only.";
  if (/^(su|-i|bash|sh)\b/.test(request)) return "guest is not in the sudoers file. This incident will be reported.";
  if (/^(apt|apt-get|brew|npm|yum|pacman|dnf)\b/.test(request)) return "Nothing to install.";
  return null;
}

export type VimState = { attempts: number; message: string; done: boolean };
const REFUSALS = [
  "E37: No write since last change (add ! to override)",
  "E162: No write since last change for buffer \"visitor\"",
  "E45: 'readonly' option is set (try :please)",
];
/** A Vim that refuses to quit at first. The fourth try, `:please` and Ctrl+C all work. */
export function vimCommand(state: VimState, line: string): VimState {
  const command = line.trim().replace(/^:/, "").toLowerCase();
  if (!command) return { ...state, message: "" };
  if (/^(please|pls|qa!+|cq)$/.test(command)) return { ...state, message: "", done: true };
  if (/^h(elp)?$/.test(command)) return { ...state, message: "Try :please" };
  if (/^(w|wq|x|xit|q|quit|exit|qa|wqa|q!+|wq!+|x!+|zz|zq)$/.test(command)) {
    const attempts = state.attempts + 1;
    return attempts > REFUSALS.length ? { attempts, message: "", done: true } : { attempts, message: REFUSALS[attempts - 1], done: false };
  }
  return { ...state, message: `E492: Not an editor command: ${command.slice(0, 40)}` };
}

/** Found relics by name, the others by hint. */
export function relicList(found: readonly EggId[]) {
  const rows = EGG_IDS.map(id => found.includes(id) ? `  [*] ${egg(id).name}` : `  [ ] ${egg(id).hint}`);
  return [`EASTER EGGS  ${found.length} of ${EGG_IDS.length}`, "", ...rows, "", found.length ? "Type open relics to see them." : "None found yet."].join("\n");
}

/** The locomotive, 48 columns, and the smoke above it. `frame` turns the wheels and moves the smoke. */
export function train(frame: number) {
  const smoke = [["      (  ) (@@) ( )", "   (@@@)"], ["     (@@) (  )  (@)", "  (   )"], ["    (  ) (@@) ( )", " (@@@)"]][frame % 3];
  const wheels = frame % 2 ? "/oo=O=O=O\\__/-O=O-   O-O  \\_/-O-O" : "/oo-O-O-O/__/=O-O=   O=O  /_\\=O=O";
  return [`${smoke[1]}${smoke[0]}`, "      ====        ________                ____", "  _D _|  |_______/        \\__I_I_____===__|  |", "   |(_)---  |   H\\________/ |   |        =|_|", "   /     |  |   H  |  |     |   |         ||", "  |      |  |   H  |__--------------------| [", "  | ________|___H__/__|_____/[][]~\\_______|", "  |/ |   |-----------I_____I [][] []  D   |", ` ${wheels}`].join("\n");
}
