import { describe, expect, it } from "vitest";
import { advance, AGENTS, answered, firstRows, pause, refresh, type Site } from "./agents";
import { INITIAL_FILES } from "./apps/finderModel";

const site: Site = { windows: [{ id: "about-portfolio", title: "About Storm Bartlett" }], front: "About Storm Bartlett", tidied: false, found: 2, total: 22, hints: [{ id: "tempest", hint: "Keep stirring the coffee." }, { id: "overclock", hint: "Press the pump in the tall case." }], minutes: 3, time: "14:02", cup: { level: .8, heat: .9, stirred: false }, opened: [] };
const three = { ...site, windows: ["a", "b", "c"].map(id => ({ id, title: id })) };
const line = (rows: ReturnType<typeof firstRows>, id: string) => rows.find(row => row.id === id)!;

describe("the agents", () => {
  it("start with one line each and move on one at a time", () => {
    const rows = firstRows(site), next = advance(rows, "files", site);
    expect(rows.map(row => row.id)).toEqual(AGENTS);
    expect(next.filter((row, i) => row !== rows[i]).map(row => row.id)).toEqual(["files"]);
  });
  it("report what the site's own files really say", () => {
    let rows = firstRows(site); expect(line(rows, "files").line).toBe("Reading Noteception");
    rows = advance(rows, "files", site);
    const said = line(rows, "files"), quote = said.line.replace("Noteception: ", "").replace("…", "");
    expect(said.state).toBe("done"); expect(quote.length).toBeGreaterThan(20); expect(INITIAL_FILES.find(file => file.id === "noteception-readme")!.content).toContain(quote);
  });
  it("give a hint for something that is still hidden, and stop when nothing is", () => {
    const rows = advance(firstRows(site), "scout", site); expect(line(rows, "scout").line).toBe("Hint: Keep stirring the coffee.");
    expect(line(firstRows({ ...site, found: 22, hints: [] }), "scout")).toMatchObject({ state: "done", line: "All 22 hidden things found" });
  });
  it("ask before they act, and say so once it is done", () => {
    const rows = firstRows(three); expect(line(rows, "windows").ask).toEqual({ label: "Tidy", act: "tidy" });
    const done = answered(rows, "windows", three); expect(line(done, "windows")).toMatchObject({ state: "done", line: "Tidied 3 windows", ask: undefined });
    // Said once: not asked again for the same windows.
    expect(refresh(done, "windows", three)).toEqual(done); expect(line(firstRows({ ...three, tidied: true }), "windows").ask).toBeUndefined();
    expect(line(advance(firstRows(site), "windows", site), "windows").ask).toMatchObject({ act: "open", app: "projects" });
    expect(line(advance(firstRows(site), "windows", { ...site, opened: ["projects"] }), "windows").ask).toMatchObject({ app: "falling-sand" });
    expect(line(advance(firstRows(site), "windows", { ...site, opened: ["projects", "falling-sand", "terminal", "pixel-studio"] }), "windows").ask).toBeUndefined();
  });
  it("follow the desktop between two turns without redrawing a row that has nothing new", () => {
    const rows = firstRows(site); expect(refresh(rows, "windows", site)[2]).toBe(rows[2]);
    expect(line(refresh(rows, "windows", three), "windows").line).toBe("3 windows are open");
  });
  it("report what is really in the cup", () => {
    const said = (now: Site) => { let rows = firstRows(now); return Array.from({ length: 8 }, () => line(rows = advance(rows, "desk", now), "desk").line).join("\n"); };
    expect(said(site)).toContain("Coffee: 80% left, hot"); expect(said({ ...site, cup: { level: 0, heat: 1, stirred: true } })).toContain("The cup is empty"); expect(said({ ...site, cup: null })).toContain("No coffee on the desk yet");
  });
  it("go to the real thing that their line is about", () => {
    let rows = firstRows(site); expect(rows.map(row => row.at)).toEqual(["projects", "sword", "about-portfolio", "cup"]);
    rows = advance(rows, "scout", site); expect(line(rows, "scout").at).toBe("cup"); rows = advance(advance(rows, "scout", site), "scout", site); expect(line(rows, "scout").at).toBe("knot");
    expect(line(advance(firstRows(site), "windows", site), "windows").at).toBe("projects");
  });
  it("change a line every 4 to 7 seconds", () => { for (let i = 0; i < 50; i++) { expect(pause(i)).toBeGreaterThanOrEqual(4000); expect(pause(i)).toBeLessThanOrEqual(7000); expect(pause(i)).not.toBe(pause(i + 1)); } });
});
