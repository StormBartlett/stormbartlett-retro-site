import type { Figure } from "./cord";
import type { Site } from "./agents";
import type { HardwareId } from "./hardwareProfiles";
import { INITIAL_FILES } from "./apps/finderModel";
import { SKILLS } from "./apps/skillsData";
import { portfolioApps } from "./PortfolioApps";

/**
 * What the agent says and does when it is asked something. It matches words against the site's own
 * files, skills and apps: the same question always gets the same answer, and nothing leaves the page.
 */
export type Act =
  | { do: "open"; app: string } | { do: "close" } | { do: "arrange" } | { do: "theme"; dark: boolean }
  | { do: "coffee" } | { do: "travel"; to: HardwareId } | { do: "takeOff" };
export type Answer = { say: string; figure: Figure; acts: Act[]; links?: { label: string; href: string }[]; /** The answer wants the keyboard next, so the field gives it up. */ play?: boolean };
export type Asked = Site & { dark: boolean };

/** What to ask, in the order it is offered. The first four greet the visitor, later ones follow what was asked. */
export const SUGGESTIONS = ["What does Storm do?", "Show me the projects", "Play something", "Tidy up", "Which skills?", "Make a coffee", "Give me a hint"];
export const suggest = (asked: readonly string[]) => asked.length ? SUGGESTIONS.filter(line => !asked.includes(line)).slice(0, 2) : SUGGESTIONS.slice(0, 4);
export const GREETING: Answer = { say: "Ask about Storm, or say what to open.", figure: "knot", acts: [] };

const text = (id: string) => INITIAL_FILES.find(file => file.id === id)?.content ?? "";
/** Paragraphs under the file's own heading. */
const paragraphs = (id: string) => text(id).split("\n\n").slice(1).map(part => part.replace(/\n/g, " "));
/** The files are in Storm's own voice; the agent speaks about Storm. */
const about = (line: string) => line.replace(/\bI'm\b/g, "Storm is").replace(/\bI (build|care|use)\b/g, (_, verb: string) => `Storm ${verb}s`).replace(/^My\b/, "Storm's");
const sentence = (line: string) => line.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? line;
const open = (...apps: string[]): Act[] => apps.map(app => ({ do: "open", app }));
const LINKS = [{ label: "GitHub", href: "https://github.com/stormbartlett" }, { label: "LinkedIn", href: "https://www.linkedin.com/in/stormbartlett/" }];

const PROJECTS = INITIAL_FILES.filter(file => file.parentId === "projects-folder").map(folder => folder.name);
const list = (names: readonly string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
const GAMES = [...portfolioApps.filter(app => ["mossblade", "snake", "star-patrol", "balloon-bastion"].includes(app.id)), { id: "falling-sand", name: "Falling Sand", description: "Sand simulation" }];

/** Everything that can be opened by name, longest name first, so that "project manager" is not "projects". */
const APPS: { id: string; names: string[]; label: string }[] = [
  ...portfolioApps.map(app => ({ id: app.id as string, label: app.name as string, names: [app.name.toLowerCase()] })),
  { id: "about-portfolio", label: "About", names: ["about window", "about storm"] }, { id: "projects", label: "Projects", names: ["projects folder", "projects"] },
  { id: "skills-md", label: "SKILL.md", names: ["skill.md", "skills"] }, { id: "skills", label: "Skills.txt", names: ["skills.txt"] },
  { id: "playground", label: "Playground", names: ["playground", "apps"] }, { id: "calculator", label: "Calculator", names: ["calculator"] },
  { id: "falling-sand", label: "Falling Sand", names: ["falling sand", "sand"] }, { id: "bin", label: "Trash", names: ["trash", "bin"] },
  { id: "activity", label: "Activity Monitor", names: ["activity monitor", "activity"] }, { id: "todo", label: "Notes", names: ["to-do", "todo", "notes"] },
  ...[["finder", "file"], ["terminal", "console", "shell"], ["snake", "snake"], ["preferences", "settings", "wallpaper"], ["postcards", "postcard", "post card"], ["focus-timer", "timer", "focus"], ["sound-lab", "sequencer"], ["relics", "secrets", "easter egg"]]
    .map(([id, ...names]) => ({ id, label: portfolioApps.find(app => app.id === id)!.name as string, names })),
];
const NAMED = APPS.flatMap(app => app.names.map(name => ({ name, app }))).sort((a, b) => b.name.length - a.name.length);

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const says = (question: string, ...words: string[]) => words.some(word => new RegExp(`(^|[^a-z0-9])${escape(word)}(s|es)?($|[^a-z0-9])`).test(question));
/** One letter wrong, missing, extra or swapped, in a word long enough to be sure. */
export function near(a: string, b: string) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return (x.length <= 1 && y.length <= 1) || (x.length === 2 && x === `${y[1]}${y[0]}`);
}
const KNOWN = ["projects", "skills", "terminal", "playground", "calculator", "coffee", "sword", "storm", "bartlett", "games", "music", "contact", "noteception", "windows", "glasses", "github", "linkedin", "settings", "trash", "react", "python", "typescript", "simulation"];
const tidyWords = (question: string) => question.toLowerCase().replace(/[’']/g, "'").replace(/[a-z]+/g, word => KNOWN.includes(word) || KNOWN.includes(`${word}s`) ? word : KNOWN.find(known => near(word, known)) ?? word).trim();

const YEARS: [HardwareId, string[], string][] = [["classic", ["1984", "macintosh", "first mac", "classic"], "1984"], ["laptop", ["2001"], "2001"], ["rgb", ["2026", "workstation"], "2026"]];
const COMMON = new Set("a an and are at be can could did do does for from get give have how i in is it its know like me my of on or our please s show so storm tell that the their them there they this to use used uses using was what when where which who why will with work worked you your about any good".split(" "));

/** The skill whose tools or name a question mentions, and the word that found it. */
function skillFor(question: string) {
  for (const skill of SKILLS) for (const tool of (skill.allowedTools ?? "").split(", ").filter(Boolean)) if (says(question, tool.toLowerCase())) return { skill, word: tool };
  for (const skill of SKILLS) for (const word of skill.name.split("-")) if (word.length > 3 && !["product", "writing", "skills", "data", "practice"].includes(word) && says(question, word)) return { skill, word };
  return null;
}
/** The best line in the files for whatever else was asked: the one that shares the most words. */
function search(question: string) {
  const words = [...new Set(question.match(/[a-z0-9+#.]{3,}/g) ?? [])].filter(word => !COMMON.has(word));
  let best = { score: 0, line: "", name: "" };
  for (const file of INITIAL_FILES) for (const line of file.content?.split("\n").filter(part => part.length > 24).flatMap(part => part.split(/(?<=\.)\s/)) ?? []) {
    const low = line.toLowerCase(), score = words.filter(word => says(low, word)).length;
    if (score > best.score) best = { score, line, name: file.name === "Read me.txt" ? INITIAL_FILES.find(node => node.id === file.parentId)!.name : file.name };
  }
  return best.score ? best : null;
}

export function answer(asked: string, site: Asked): Answer {
  const q = tidyWords(asked), any = (...words: string[]) => says(q, ...words), count = site.windows.length;
  if (!q) return GREETING;
  const asksFor = /^(please )?(open|launch|start|run)\b/.test(q) ? NAMED.find(({ name }) => says(q, name)) : undefined;
  if (asksFor && asksFor.app.id !== "projects") return { say: `${asksFor.app.label} is open.`, figure: "sheet", acts: open(asksFor.app.id) };

  /* What to do with the room. */
  if (any("tidy", "arrange", "clean up", "tile", "side by side", "organise", "organize")) return count > 1
    ? { say: `Done. All ${count} windows are in sight.`, figure: "tick", acts: [{ do: "arrange" }] }
    : { say: count ? "Only one window is open, so there is nothing to arrange." : "No windows are open. It is tidy already.", figure: "tick", acts: [] };
  if (/\bclose\b/.test(q) || any("clear the room", "put everything away")) return count ? { say: count === 1 ? "I closed the window." : `I closed ${count} windows.`, figure: "tick", acts: [{ do: "close" }] } : { say: "No windows are open.", figure: "knot", acts: [] };
  if (any("take off", "glasses off", "remove the glasses")) return { say: "The glasses are off.", figure: "knot", acts: [{ do: "takeOff" }] };
  if (any("dark mode", "night", "dark")) return { say: site.dark ? "It is dark already." : "It is evening now.", figure: "moon", acts: site.dark ? [] : [{ do: "theme", dark: true }] };
  if (any("light mode", "day", "daylight", "light", "bright")) return { say: site.dark ? "It is morning now." : "It is light already.", figure: "sun", acts: site.dark ? [{ do: "theme", dark: false }] : [] };
  const year = YEARS.find(([, words]) => any(...words));
  if (year && !any("published")) return { say: `Going to ${year[2]}.`, figure: "bolt", acts: [{ do: "travel", to: year[0] }] };

  /* Things on the desk. */
  if (any("coffee", "cappuccino", "cup")) return !site.cup ? { say: "Here is a coffee. You can stir it and drink it.", figure: "cup", acts: [{ do: "coffee" }] }
    : { say: site.cup.level < .06 ? "The cup is empty. Tap it for a refill." : `The cup is ${Math.round(site.cup.level * 100)}% full and ${site.cup.heat > .55 ? "hot" : site.cup.heat > .15 ? "warm" : "cold"}.`, figure: "cup", acts: [] };
  if (any("sword", "stone")) return { say: "I am tied to the sword. Pull it to go back to 1984. The button on the stone goes to the next computer.", figure: "bolt", acts: [] };
  if (any("time", "clock")) return { say: `It is ${site.time}. You have been here ${site.minutes < 1 ? "less than a minute" : `${site.minutes} minute${site.minutes === 1 ? "" : "s"}`}.`, figure: "knot", acts: [] };
  if (any("secret", "easter egg", "hidden", "hint")) return { say: site.hints.length ? `${site.found} of ${site.total} hidden things found. A hint: ${site.hints[0].hint}` : `You found all ${site.total} hidden things.`, figure: "question", acts: open("relics") };

  /* The agent itself. */
  if (any("who are you", "what are you", "are you an ai", "are you ai", "are you real", "chatgpt", "claude", "llm", "bot")) return { say: "I am a small program in this page, not a language model. I match your words with Storm's files and open the right windows.", figure: "knot", acts: [] };
  if (any("help", "what can you do", "what can i ask", "commands")) return { say: "I open and arrange windows, and answer from Storm's files. Try projects, skills, a game or an app by name.", figure: "knot", acts: [] };
  if (/^(hi|hello|hey|good (morning|evening|afternoon))\b/.test(q)) return { say: "Hello. Ask about Storm, or say what to open.", figure: "person", acts: [] };
  if (any("thank", "thanks")) return { say: "You are welcome.", figure: "tick", acts: [] };

  /* Storm. */
  if (any("contact", "hire", "email", "reach", "github", "linkedin", "social", "message storm")) return { say: "Storm is on GitHub and LinkedIn.", figure: "person", acts: [], links: LINKS };
  if (any("falling sand", "sand") && any("project", "game about", "rust", "what is", "about")) return { say: sentence(paragraphs("sand-readme")[0]), figure: "layers", acts: open("falling-sand", "project-fallingsand") };
  if (any("noteception", "notetime")) return { say: `Noteception is a current project: ${paragraphs("noteception-readme")[0]}`, figure: "layers", acts: open("project-tasks") };
  if (any("this site", "this page", "this portfolio", "website", "how is this made", "built with")) return { say: sentence(paragraphs("about-file")[3].replace(/^ABOUT THIS SITE\s*/, "")), figure: "sheet", acts: open("about") };
  if (any("project manager")) return { say: "This is what Storm works on now.", figure: "layers", acts: open("project-tasks") };
  if (any("project", "portfolio", "made", "built", "building")) return { say: `${PROJECTS.length} projects: ${list(PROJECTS)}.`, figure: "layers", acts: open("project-tasks", "projects") };
  if (any("job", "employer", "unsw", "company", "current work", "where does storm work", "experience")) return { say: "Storm is a software developer at UNSW, and works on Noteception.", figure: "person", acts: open("project-tasks") };
  if (any("what does storm do", "who is storm", "about storm", "who is this", "storm bartlett", "bio", "resume", "cv") || /^(about|storm)$/.test(q)) return { say: about(paragraphs("about-file")[0]), figure: "person", acts: open("about-portfolio") };
  if (any("care about", "values")) return { say: about(paragraphs("about-file")[2]), figure: "person", acts: open("about-portfolio") };
  if (any("skill", "stack", "technologies", "tools", "languages") && !any("skills.txt")) return { say: `${SKILLS.length} skill files, from AI products to simulation. Each one says when Storm uses it.`, figure: "bolt", acts: open("skills-md") };

  /* Things to do, and apps by name. */
  if (any("play", "game", "bored", "fun")) {
    const named = GAMES.find(game => any(game.name.toLowerCase(), game.id.split("-")[0])), next = named ?? GAMES.find(game => !site.opened.includes(game.id)) ?? GAMES[site.opened.length % GAMES.length];
    if (any("music", "song", "sound")) return { say: "Sound Lab is a music sequencer. Click the steps, then press play.", figure: "note", acts: open("sound-lab") };
    return { say: `${next.name}. ${next.description}.`, figure: "play", acts: open(next.id), play: true };
  }
  if (any("music", "song", "sound", "beat")) return { say: "Sound Lab is a music sequencer. Click the steps, then press play.", figure: "note", acts: open("sound-lab") };
  if (any("draw", "paint", "pixel")) return { say: "Pixel Studio is open. Draw what you like.", figure: "sheet", acts: open("pixel-studio") };
  if (any("write", "note")) return { say: "Files has a Notes folder. Your notes stay in this browser.", figure: "sheet", acts: open("finder") };
  if (any("calculate", "sum", "maths", "math") || /\d\s*[-+*/x]\s*\d/.test(q)) return { say: "Here is the calculator.", figure: "sheet", acts: open("calculator") };
  const named = NAMED.find(({ name }) => says(q, name));
  if (named) return { say: `${named.app.label} is open.`, figure: "sheet", acts: open(named.app.id) };

  const skill = skillFor(q);
  if (skill) return { say: `Yes: ${skill.word}. ${skill.skill.name} says: “${sentence(skill.skill.description)}”`, figure: "bolt", acts: open("skills-md") };
  const found = search(q);
  if (found) return { say: `${found.name} says: “${found.line}”`, figure: "sheet", acts: open("finder") };
  return { say: "I did not find that in Storm's files. Try projects, skills, or the name of an app.", figure: "question", acts: [] };
}
