import { describe, expect, it, vi } from "vitest";
vi.mock("next/dynamic", () => ({ default: () => () => null }));
import { answer, GREETING, near, SUGGESTIONS, type Asked } from "./answers";
import { FIGURES } from "./cord";
import { INITIAL_FILES } from "./apps/finderModel";
import { SKILLS } from "./apps/skillsData";
import { portfolioApps } from "./PortfolioApps";

const site: Asked = { windows: [{ id: "about-portfolio", title: "About Storm Bartlett" }], front: "About Storm Bartlett", tidied: false, found: 1, total: 22, hints: [{ id: "sword", hint: "Something on the desk can be pulled out." }], minutes: 0, time: "14:02", cup: null, opened: [], dark: true };
const three = { ...site, windows: ["a", "b", "c"].map(id => ({ id, title: id })) };
const opens = (question: string, now = site) => answer(question, now).acts.flatMap(act => act.do === "open" ? [act.app] : []);
const file = (id: string) => INITIAL_FILES.find(node => node.id === id)!.content!;

describe("what the agent answers", () => {
  it("speaks about Storm with the words of the site's own files", () => {
    const { say, acts } = answer("What does Storm do?", site);
    expect(say).toBe("Storm is a software engineer focused on AI and agentic systems. Storm builds agents, the tools they use, and the interfaces people use to work with them.");
    expect(file("about-file")).toContain(say.replace("Storm is", "I'm").replace("Storm builds", "I build")); expect(acts).toEqual([{ do: "open", app: "about-portfolio" }]);
    expect(answer("what is noteception", site).say).toContain(file("noteception-readme").split("\n\n")[1]);
  });
  it("names every project folder and opens the real windows, the main one last so that it is in front", () => {
    const { say } = answer("Show me the projects", site);
    for (const folder of INITIAL_FILES.filter(node => node.parentId === "projects-folder")) expect(say).toContain(folder.name);
    expect(opens("Show me the projects")).toEqual(["project-tasks", "projects"]);
  });
  it("opens any app by its name", () => { for (const app of portfolioApps) expect(opens(`open ${app.name}`), app.name).toContain(app.id); expect(opens("open the trash")).toEqual(["bin"]); expect(opens("open project manager")).toEqual(["project-tasks"]); });
  it("plays a game that has not been opened yet", () => {
    const first = opens("Play something")[0]; expect(answer("Play something", site).play).toBe(true); expect(opens("Play something", { ...site, opened: [first] })[0]).not.toBe(first);
    expect(opens("play snake")).toEqual(["snake"]); expect(opens("play some music")).toEqual(["sound-lab"]);
  });
  it("only says what it did: tidy, close, light and dark", () => {
    expect(answer("Tidy up", three)).toMatchObject({ say: "Done. All 3 windows are in sight.", acts: [{ do: "arrange" }] }); expect(answer("Tidy up", site).acts).toEqual([]);
    expect(answer("close everything", three).acts).toEqual([{ do: "close" }]); expect(answer("close all", { ...site, windows: [] }).acts).toEqual([]);
    expect(answer("dark mode", site).acts).toEqual([]); expect(answer("switch to light mode", site).acts).toEqual([{ do: "theme", dark: false }]);
  });
  it("knows the desk and the other years", () => {
    expect(answer("make me a coffee", site).acts).toEqual([{ do: "coffee" }]); expect(answer("coffee?", { ...site, cup: { level: .5, heat: .9, stirred: false } })).toMatchObject({ say: "The cup is 50% full and hot.", acts: [] });
    expect(answer("take me to 1984", site).acts).toEqual([{ do: "travel", to: "classic" }]); expect(answer("what time is it", site).say).toContain("14:02");
  });
  it("quotes the skill or the file that a word comes from", () => {
    expect(answer("Does Storm know Docker?", site).say).toContain(SKILLS.find(skill => skill.name === "engineering-practice")!.name);
    const { say } = answer("anything about genetic algorithms", site), quote = say.match(/“(.*)”/)![1]; expect(INITIAL_FILES.some(node => node.content?.includes(quote))).toBe(true);
  });
  it("does not claim to be a language model, and says when it found nothing", () => {
    expect(answer("are you an AI?", site).say).toContain("not a language model"); expect(answer("zebra crossing", site)).toMatchObject({ figure: "question", acts: [] }); expect(answer("  ", site)).toBe(GREETING);
  });
  it("forgives one wrong letter in a long word", () => { expect(near("projcets", "projects")).toBe(true); expect(near("cat", "car")).toBe(false); expect(near("terminal", "terrible")).toBe(false); expect(opens("show projetcs")).toContain("projects"); });
  it("is short, plain and drawn with a figure that exists", () => {
    for (const question of [...SUGGESTIONS, "skills", "contact", "help", "sword", "secrets", "unsw", "react", "this site", "falling sand project", "hello", "thanks", "xyz"]) {
      const { say, figure } = answer(question, site); expect(say.length, say).toBeLessThan(175); expect(say).not.toMatch(/[!—]|\bI'm\b/); expect(FIGURES).toContain(figure);
    }
    for (const question of SUGGESTIONS.slice(0, 3)) expect(answer(question, site).acts.length, question).toBeGreaterThan(0);
  });
});
