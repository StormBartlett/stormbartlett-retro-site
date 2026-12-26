import { INITIAL_FILES } from "./apps/finderModel";

/**
 * The agent's four workers: small jobs that this page really does. They read the site's own files, look
 * for hidden things, suggest what to open and watch the desk, and every line comes from what they found.
 * `at` is the real thing the line is about: the worker goes there. No clock and no DOM here, so all of it
 * can be tested. What the agent answers to a question is in answers.ts.
 */
export type AgentId = "files" | "scout" | "windows" | "desk";
export type Site = {
  windows: { id: string; title: string }[]; /** Front window's title. */ front: string | null; /** These windows have been put side by side already. */ tidied: boolean;
  found: number; total: number; /** One hint for each hidden thing that is still hidden. */ hints: readonly { id: string; hint: string }[]; minutes: number; time: string;
  cup: { level: number; heat: number; stirred: boolean } | null;
  /** Ids of everything opened during this visit. */
  opened: readonly string[];
};
/** Something the visitor can say yes to. */
export type Ask = { label: string; act: "tidy" } | { label: string; act: "open"; app: string };
export type Report = { state: "running" | "waiting" | "done"; line: string; /** Opened by a tap on the worker. */ app: string; /** "sword", "cup", "knot" (the agent itself), or the id of an app. */ at: string; ask?: Ask };
export type Row = Report & { id: AgentId; name: string; turn: number };

const NAMES: Record<AgentId, string> = { files: "Reader", scout: "Scout", windows: "Guide", desk: "Desk" };
export const AGENTS = Object.keys(NAMES) as AgentId[];

const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? "" : "s"}`;
/** The first real sentence of a file, cut at a word so that it fits two lines. */
function gist(text: string, room: number) {
  const line = text.split("\n").find(part => part.length > 60) ?? text;
  if (line.length <= room) return line;
  return `${line.slice(0, line.lastIndexOf(" ", room)).replace(/[\s,.;:]+$/, "")}…`;
}
const PAPERS = INITIAL_FILES.filter(file => file.kind === "text" && file.content).map(file => {
  const folder = INITIAL_FILES.find(node => node.id === file.parentId);
  const project = folder?.parentId === "projects-folder", app = project ? "projects" : "finder";
  return { name: project ? folder.name : file.name, content: file.content!, app, at: file.id === "about-file" ? "about-portfolio" : file.id === "skills-file" ? "skills" : app };
}).sort((a, b) => Number(b.app === "projects") - Number(a.app === "projects"));

/** Which real thing a hint is about. The terminal's secrets are in the terminal. */
const HIDDEN_AT: Record<string, string> = { sword: "sword", button: "sword", runes: "sword", tempest: "cup", refill: "cup", ...Object.fromEntries(["timetravel", "fastfetch", "smi", "train", "cow", "vim", "sandwich"].map(id => [id, "terminal"])) };
/** What the guide suggests until it has been opened. */
const PLACES = [
  { app: "projects", line: "You have not seen the projects yet" },
  { app: "falling-sand", line: "Falling Sand runs in this window" },
  { app: "terminal", line: "The terminal takes real commands" },
  { app: "pixel-studio", line: "You can draw in Pixel Studio" },
];
/** Each job takes two turns: say what it is doing, then say what came out. */
const JOBS: Record<AgentId, (turn: number, site: Site) => Report> = {
  files(turn) {
    const paper = PAPERS[(turn >> 1) % PAPERS.length];
    return turn % 2 ? { state: "done", line: `${paper.name}: ${gist(paper.content, 56 - paper.name.length)}`, app: paper.app, at: paper.at } : { state: "running", line: `Reading ${paper.name}`, app: paper.app, at: paper.at };
  },
  scout(turn, { found, total, hints }) {
    const app = "relics";
    if (!hints.length) return { state: "done", line: `All ${total} hidden things found`, app, at: "sword" };
    const next = hints[(turn >> 1) % hints.length];
    return turn % 2 ? { state: "done", line: `Hint: ${next.hint}`, app, at: HIDDEN_AT[next.id] ?? "knot" } : { state: "running", line: `Hidden things: ${found} of ${total} found`, app, at: "sword" };
  },
  windows(turn, { windows, front, tidied, opened }) {
    const app = "finder", at = windows.find(win => win.title === front)?.id ?? windows[0]?.id ?? "knot", next = PLACES.filter(place => !opened.includes(place.app));
    if (windows.length >= 3 && !tidied && turn % 2 === 0) return { state: "waiting", line: `${windows.length} windows are open`, app, at, ask: { label: "Tidy", act: "tidy" } };
    if (next.length && turn % 2) { const place = next[(turn >> 1) % next.length]; return { state: "waiting", line: place.line, app: place.app, at: place.app, ask: { label: "Open", act: "open", app: place.app } }; }
    if (!windows.length) return { state: "running", line: "Waiting for a window to open", app, at };
    return { state: "running", line: front ? `Following you in ${front}` : `Watching ${count(windows.length, "window")}`, app, at };
  },
  desk(turn, { minutes, time, cup }) {
    const at = "cup", clock: Report = { state: "running", line: minutes < 1 ? `It is ${time}. You just arrived` : `It is ${time}. You have been here ${count(minutes, "minute")}`, app: "focus-timer", at };
    const coffee: Report = !cup ? { state: "waiting", line: "No coffee on the desk yet", app: "relics", at }
      : cup.level < .06 ? { state: "waiting", line: "The cup is empty. Tap it for a refill", app: "relics", at }
      : { state: "running", line: `Coffee: ${Math.round(cup.level * 100)}% left, ${cup.heat > .55 ? "hot" : cup.heat > .15 ? "warm" : "cold"}${cup.stirred ? ", stirred" : ""}`, app: "relics", at };
    return turn % 2 ? clock : coffee;
  },
};

const report = (id: AgentId, turn: number, site: Site): Row => ({ ...JOBS[id](turn, site), id, name: NAMES[id], turn });
export const firstRows = (site: Site) => AGENTS.map(id => report(id, 0, site));
/** The agent moves on to its next line; the others keep theirs. */
export const advance = (rows: readonly Row[], id: AgentId, site: Site) => rows.map(row => row.id === id ? report(id, row.turn + 1, site) : row);
/** Says the same thing about what is on the desktop now, for when a window opens or closes in between. A finished job stays finished. */
export const refresh = (rows: readonly Row[], id: AgentId, site: Site) => rows.map(row => {
  if (row.id !== id || row.state === "done") return row;
  const now = report(id, row.turn, site);
  return now.line === row.line && now.at === row.at && now.ask?.label === row.ask?.label ? row : now;
});
const OPENED: Record<string, string> = { projects: "Projects", "falling-sand": "Falling Sand", terminal: "Terminal", "pixel-studio": "Pixel Studio" };
/** What the worker says once the visitor has said yes. */
export const answered = (rows: readonly Row[], id: AgentId, site: Site) => rows.map((row): Row => row.id === id && row.ask
  ? { ...row, state: "done", ask: undefined, line: row.ask.act === "tidy" ? `Tidied ${count(site.windows.length, "window")}` : `Opened ${OPENED[row.app] ?? "it"}` } : row);

/** 4 to 7 seconds, never the same twice in a row. */
export const pause = (step: number) => 4000 + step * 1700 % 3001;
