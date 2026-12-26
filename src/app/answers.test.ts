import { describe, expect, it, vi } from "vitest";
vi.mock("next/dynamic", () => ({ default: () => () => null }));
import { answer, EXAMPLES, near, plain, type Asked } from "./answers";
import { INITIAL_FILES } from "./apps/finderModel";
import { SKILLS } from "./apps/skillsData";
import { portfolioApps } from "./PortfolioApps";

const site: Asked = { windows: [{ id: "about-portfolio", title: "About Storm Bartlett" }], front: "About Storm Bartlett", cup: null, opened: [], dark: true, desk: true };
const three = { ...site, windows: ["terminal", "projects", "finder"].map(id => ({ id, title: id })) };
const opens = (question: string, now = site) => answer(question, now).acts.flatMap(act => act.do === "open" ? [act.app] : []);
const file = (id: string) => INITIAL_FILES.find(node => node.id === id)!.content!;

describe("what the voice control answers", () => {
  it("introduces the bots", () => { for (const q of ["who are the agents", "What are these bots?", "who is Patch"]) expect(answer(q, site).say).toContain("Lumen design"); });
  it("speaks about Storm with the words of the site's own files", () => {
    const { say, acts } = answer("What does Storm do?", site);
    expect(file("about-file")).toContain(say.replace("Storm is", "I'm").replace("Storm builds", "I build")); expect(acts).toEqual([{ do: "open", app: "about-portfolio" }]);
    expect(answer("what is noteception", site).say).toContain(file("noteception-readme").split("\n\n")[1]);
  });
  it("names every project folder and opens them", () => {
    const { say } = answer("show me the projects", site);
    for (const folder of INITIAL_FILES.filter(node => node.parentId === "projects-folder")) expect(say).toContain(folder.name);
    expect(opens("show me the projects")).toEqual(["projects"]);
  });
  it("opens any app by its name", () => { for (const app of portfolioApps) expect(opens(`open ${app.name}`), app.name).toEqual([app.id]); expect(opens("open the terminal")).toEqual(["terminal"]); expect(opens("please open the trash")).toEqual(["bin"]); expect(opens("open project manager")).toEqual(["project-tasks"]); });
  it("closes one window or all of them, and only what is open", () => {
    expect(answer("close everything", three)).toEqual({ say: "3 windows are closed.", acts: [{ do: "close" }] }); expect(answer("close the terminal", three).acts).toEqual([{ do: "close", app: "terminal" }]);
    expect(answer("close the terminal", site)).toEqual({ say: "Terminal is not open.", acts: [] }); expect(answer("close all", { ...site, windows: [] }).acts).toEqual([]);
    expect(answer("tidy up", three).acts).toEqual([{ do: "arrange" }]); expect(answer("tidy up", site).acts).toEqual([]);
  });
  it("says only what it does: light, dark, the view and the glasses", () => {
    expect(answer("dark mode", site).acts).toEqual([]); expect(answer("switch to light mode", site).acts).toEqual([{ do: "theme", dark: false }]); expect(answer("dark mode", { ...site, dark: false }).acts).toEqual([{ do: "theme", dark: true }]);
    expect(answer("take off the glasses", site).acts).toEqual([{ do: "takeOff" }]); expect(answer("take off the glasses", { ...site, desk: false }).acts).toEqual([]);
    expect(answer("full screen", site).acts).toEqual([{ do: "view", full: true }]); expect(answer("show the desk", { ...site, desk: false }).acts).toEqual([{ do: "view", full: false }]);
  });
  it("knows the desk and the other years", () => {
    expect(answer("make a coffee", site).acts).toEqual([{ do: "coffee" }]); expect(answer("make a coffee", { ...site, desk: false }).acts).toEqual([]);
    expect(answer("coffee?", { ...site, cup: { level: .5, heat: .9, stirred: false } })).toEqual({ say: "The cup is 50% full and hot.", acts: [] });
    expect(answer("go back to 1984", site).acts).toEqual([{ do: "travel", to: "classic" }]);
  });
  it("understands what a speech engine writes", () => {
    expect(plain("Open skill dot MD")).toBe("open skill.md"); expect(answer("go back to nineteen eighty-four", site).acts).toEqual([{ do: "travel", to: "classic" }]);
    expect(answer("what is note section", site).say).toContain("Noteception"); expect(opens("Open Terminal.")).toEqual(["terminal"]);
  });
  it("quotes the skill or the file that a word comes from", () => {
    expect(answer("Does Storm know Docker?", site).say).toContain(SKILLS.find(skill => skill.name === "engineering-practice")!.name);
    const { say } = answer("anything about genetic algorithms", site), quote = say.match(/“(.*)”/)![1]; expect(INITIAL_FILES.some(node => node.content?.includes(quote))).toBe(true);
  });
  it("does not claim to be a language model, and says when it found nothing", () => {
    expect(answer("are you an AI?", site).say).toContain("not a language model"); expect(answer("zebra crossing", site).acts).toEqual([]); expect(answer("  ", site)).toEqual({ say: "", acts: [] });
  });
  it("forgives one wrong letter in a long word", () => { expect(near("projcets", "projects")).toBe(true); expect(near("cat", "car")).toBe(false); expect(near("terminal", "terrible")).toBe(false); expect(opens("show projetcs")).toEqual(["projects"]); });
  it("is short and plain", () => {
    for (const question of [...EXAMPLES, "skills", "contact", "help", "sword", "unsw", "react", "this site", "falling sand project", "hello", "thanks", "xyz"]) { const { say } = answer(question, site); expect(say.length, say).toBeLessThan(180); expect(say).not.toMatch(/[!—]|\bI'm\b/); }
    for (const question of EXAMPLES) expect(answer(question, site).acts.length, question).toBeGreaterThan(0);
  });
});
