import type { Site } from "./siteState";
import type { HardwareId } from "./hardwareProfiles";
import { INITIAL_FILES } from "./apps/finderModel";
import { SKILLS } from "./apps/skillsData";
import { portfolioApps } from "./PortfolioApps";

/**
 * What the glasses do with a spoken or typed sentence. It matches words against the site's own files,
 * skills and apps: the same sentence always gets the same answer, and nothing leaves the page.
 */
export type Act =
  | { do: "open"; app: string } | { do: "close"; app?: string } | { do: "arrange" } | { do: "theme"; dark: boolean }
  | { do: "coffee" } | { do: "travel"; to: HardwareId } | { do: "takeOff" } | { do: "view"; full: boolean };
export type Answer = { say: string; acts: Act[]; links?: { label: string; href: string }[] };
export type Asked = Site & { dark: boolean; /** The 3D desk is in view, so there is a cup and a pair of glasses. */ desk: boolean };

/** Shown under the empty field. Each one is a real command. */
export const EXAMPLES = ["What does Storm do?", "Show me the projects", "Make a coffee"];

const text = (id: string) => INITIAL_FILES.find(file => file.id === id)?.content ?? "";
/** Paragraphs under the file's own heading. */
const paragraphs = (id: string) => text(id).split("\n\n").slice(1).map(part => part.replace(/\n/g, " "));
/** The files are in Storm's own voice; the answers speak about Storm. */
const about = (line: string) => line.replace(/\bI'm\b/g, "Storm is").replace(/\bI (build|care|use)\b/g, (_, verb: string) => `Storm ${verb}s`).replace(/^My\b/, "Storm's");
const sentence = (line: string) => line.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? line;
const open = (...apps: string[]): Act[] => apps.map(app => ({ do: "open", app }));
const LINKS = [{ label: "GitHub", href: "https://github.com/stormbartlett" }, { label: "LinkedIn", href: "https://www.linkedin.com/in/stormbartlett/" }];
const PROJECTS = INITIAL_FILES.filter(file => file.parentId === "projects-folder").map(folder => folder.name);
const list = (names: readonly string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** Other names for the apps. An app that the site no longer has drops out by itself. */
const ALIASES: Record<string, string[]> = { finder: ["file", "folder", "notes"], terminal: ["console", "shell", "command line"], preferences: ["settings", "preferences", "wallpaper", "control panel"], "project-tasks": ["current work"] };
/** Everything that can be opened by name, longest name first, so that "project manager" is not "projects". */
const NAMED = [
  ...portfolioApps.map(app => ({ id: app.id as string, label: app.name as string, names: [app.name.toLowerCase(), ...ALIASES[app.id] ?? []] })),
  { id: "about-portfolio", label: "About", names: ["about window", "about page", "about storm", "open about", "close about"] }, { id: "projects", label: "Projects", names: ["projects folder", "projects"] },
  { id: "skills-md", label: "SKILL.md", names: ["skill.md", "skills.md", "skills"] }, { id: "skills", label: "Skills.txt", names: ["skills.txt", "skills text"] },
  { id: "bin", label: "Trash", names: ["trash", "bin"] },
].flatMap(app => app.names.map(name => ({ name, app }))).sort((a, b) => b.name.length - a.name.length);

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
const KNOWN = ["projects", "skills", "terminal", "coffee", "sword", "storm", "bartlett", "contact", "noteception", "windows", "glasses", "github", "linkedin", "settings", "trash", "react", "python", "typescript", "simulation", "portfolio"];
/** Speech engines write words where a keyboard writes signs and digits. */
const HEARD: [RegExp, string][] = [[/\bskills? (dot|point) (md|m d)\b/g, "skill.md"], [/\bskills? (dot|point) (txt|text)\b/g, "skills.txt"], [/\bnineteen eighty[- ]four\b/g, "1984"], [/\b(two thousand|twenty oh) (and )?one\b/g, "2001"], [/\btwenty twenty[- ]six\b/g, "2026"], [/\bnote ?(time|ception|session|section)\b/g, "noteception"], [/\blinked in\b/g, "linkedin"], [/\bgit hub\b/g, "github"]];
export const plain = (question: string) => HEARD.reduce((line, [from, to]) => line.replace(from, to), question.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim())
  .replace(/[a-z]+/g, word => KNOWN.includes(word) || KNOWN.includes(`${word}s`) ? word : KNOWN.find(known => near(word, known)) ?? word);

const YEARS: [HardwareId, string[]][] = [["classic", ["1984", "macintosh", "first mac", "the eighties"]], ["laptop", ["2001"]], ["rgb", ["2026", "workstation", "the present"]]];
const YEAR_NAMES: Record<string, string> = { classic: "1984", laptop: "2001", rgb: "2026" };
const COMMON = new Set("a an and are at be can could did do does for from get give have how i in is it its know like me my of on or our please s show so storm tell that the their them there they this to use used uses using was what when where which who why will with work worked you your about any good".split(" "));

/** The skill whose tools or name a question mentions, and the word that found it. */
function skillFor(question: string) {
  for (const skill of SKILLS) for (const tool of (skill.allowedTools ?? "").split(", ").filter(Boolean)) if (says(question, tool.toLowerCase())) return { skill, word: tool };
  for (const skill of SKILLS) for (const word of skill.name.split("-")) if (word.length > 3 && !["product", "writing", "skills", "data", "practice", "answer", "checks"].includes(word) && says(question, word)) return { skill, word: word[0].toUpperCase() + word.slice(1) };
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
const nothing = (say: string): Answer => ({ say, acts: [] });

export function answer(asked: string, site: Asked): Answer {
  const q = plain(asked), any = (...words: string[]) => says(q, ...words), count = site.windows.length, named = NAMED.find(({ name }) => says(q, name))?.app;
  if (!q) return nothing("");

  /* The windows. */
  if (/\b(close|hide|put away|clear)\b/.test(q)) {
    const one = named && !any("everything", "all") && site.windows.find(win => win.id === named.id);
    if (one) return { say: `${named.label} is closed.`, acts: [{ do: "close", app: one.id }] };
    if (named && !any("everything", "all")) return nothing(`${named.label} is not open.`);
    return count ? { say: count === 1 ? "The window is closed." : `${count} windows are closed.`, acts: [{ do: "close" }] } : nothing("No windows are open.");
  }
  if (any("tidy", "arrange", "clean up", "tile", "side by side", "organise", "organize")) return count > 1 ? { say: `${count} windows are side by side.`, acts: [{ do: "arrange" }] } : nothing(count ? "Only one window is open." : "No windows are open.");
  if (/^(please |can you |could you )?(open|launch|start|run)\b/.test(q) && named) return { say: `${named.label} is open.`, acts: open(named.id) };

  /* The room, the desk and the other years. */
  if (any("take off", "glasses off", "remove the glasses")) return site.desk ? { say: "The glasses are off.", acts: [{ do: "takeOff" }] } : nothing("You are not wearing the glasses here.");
  if (any("full screen", "fullscreen")) return site.desk ? { say: "The desktop fills the screen.", acts: [{ do: "view", full: true }] } : nothing("The desktop fills the screen already.");
  if (any("3d desk", "3d view", "back to the desk", "show the desk")) return site.desk ? nothing("This is the 3D desk.") : { say: "Back at the desk.", acts: [{ do: "view", full: false }] };
  if (any("dark mode", "dark", "night")) return site.dark ? nothing("Dark mode is on already.") : { say: "Dark mode is on.", acts: [{ do: "theme", dark: true }] };
  if (any("light mode", "light", "bright", "daylight")) return site.dark ? { say: "Light mode is on.", acts: [{ do: "theme", dark: false }] } : nothing("Light mode is on already.");
  const year = YEARS.find(([, words]) => any(...words));
  if (year) return { say: `Going to ${YEAR_NAMES[year[0]]}.`, acts: [{ do: "travel", to: year[0] }] };
  if (any("2029")) return nothing("This is 2029.");
  if (any("coffee", "cappuccino", "cup", "latte")) return !site.desk ? nothing("The coffee is on the 3D desk. Say “show the desk” first.")
    : !site.cup ? { say: "The coffee is on the desk. You can stir it and drink it.", acts: [{ do: "coffee" }] }
    : nothing(site.cup.level < .06 ? "The cup is empty. Tap it for a refill." : `The cup is ${Math.round(site.cup.level * 100)}% full and ${site.cup.heat > .55 ? "hot" : site.cup.heat > .15 ? "warm" : "cold"}.`);
  if (any("sword", "stone")) return nothing("Pull the sword to go back to 1984. The button on the stone goes to the next computer.");

  /* The voice control itself. */
  if (/\b(who|what) (are|is|do) .*\b(agents|bots|patch|lumen|grain|memo)\b/.test(q)) return nothing("Patch does releases, Lumen design, Grain graphics and Memo research. They show how agents could report their work. Click one to see its history.");
  if (any("who are you", "what are you", "are you an ai", "are you ai", "are you real", "chatgpt", "claude", "llm", "bot")) return nothing("This is a small program in the page, not a language model. It matches your words with Storm's files.");
  if (any("help", "what can you do", "what can i ask", "what can i say", "commands")) return nothing("Ask what Storm does, or name something to open. You can also say “dark mode”, “close everything” or “go back to 1984”.");
  if (/^(hi|hello|hey|good (morning|evening|afternoon))\b/.test(q)) return nothing("Hello. Ask about Storm, or say what to open.");
  if (any("thank", "thanks")) return nothing("You are welcome.");

  /* Storm. */
  if (any("contact", "hire", "email", "reach", "github", "linkedin", "social", "message storm")) return { say: "Storm is on GitHub and LinkedIn.", acts: [], links: LINKS };
  if (any("falling sand", "sand")) return { say: sentence(paragraphs("sand-readme")[0]), acts: open("project-fallingsand") };
  if (any("noteception")) return { say: `Noteception is a current project: ${paragraphs("noteception-readme")[0]}`, acts: open("project-tasks") };
  if (any("this site", "this page", "this portfolio", "website", "how is this made", "built with")) return { say: sentence(paragraphs("portfolio-readme")[1]), acts: open("projects") };
  if (any("project manager", "working on", "work on now", "current work")) return { say: "This is what Storm works on now.", acts: open("project-tasks") };
  if (any("project", "portfolio", "made", "built", "building")) return { say: `${PROJECTS.length} projects: ${list(PROJECTS)}.`, acts: open("projects") };
  if (any("job", "employer", "unsw", "company", "where does storm work", "experience")) return { say: "Storm is a software developer at UNSW, and works on Noteception.", acts: open("project-tasks") };
  if (any("what does storm do", "who is storm", "about storm", "who is this", "storm bartlett", "bio", "resume", "cv") || /^(about|storm)$/.test(q)) return { say: about(paragraphs("about-file")[0]), acts: open("about-portfolio") };
  if (any("care about", "values")) return { say: about(paragraphs("about-file")[2]), acts: open("about-portfolio") };
  if (any("skill", "stack", "technologies", "tools", "languages") && named?.id !== "skills") return { say: `${SKILLS.length} skill files, from AI products to simulation. Each one says when Storm uses it.`, acts: open("skills-md") };
  if (named) return { say: `${named.label} is open.`, acts: open(named.id) };

  const skill = skillFor(q);
  if (skill) return { say: `Yes: ${skill.word}. ${skill.skill.name} says: “${sentence(skill.skill.description)}”`, acts: open("skills-md") };
  const found = search(q);
  if (found) return { say: `${found.name} says: “${found.line}”`, acts: open("finder") };
  return nothing("That is not in Storm's files. Try projects, skills, or the name of an app.");
}
