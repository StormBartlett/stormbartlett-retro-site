import { describe, expect, it } from "vitest";
import { era } from "../eras";
import { cowsay, eraForYear, fastfetch, nvidiaSmi, relicList, sudo, train, vimCommand, type VimState } from "./terminalEggs";

const start: VimState = { attempts: 0, message: "", done: false };
describe("terminal extras", () => {
  it("lands every year on a generation and refuses the rest", () => {
    for (const [year, id] of [["1", "classic"], ["1984", "classic"], ["2001", "laptop"], ["2026", "rgb"], ["2027", "rgb"], ["2029", "spatial"], ["9999", "spatial"], ["future", "spatial"], ["III", "rgb"]] as const) expect(eraForYear(year)?.id, year).toBe(id);
    for (const bad of ["", "0", "-5", "12.5", "20261", "constructor", "soon"]) expect(eraForYear(bad), bad).toBeNull();
  });
  it("lets people out of Vim: on the fourth try, when asked nicely, never for nonsense", () => {
    let state = start; for (const line of [":q", ":q!", ":wq"]) { state = vimCommand(state, line); expect(state.done).toBe(false); expect(state.message).not.toBe(""); }
    expect(vimCommand(state, ":q").done).toBe(true); expect(vimCommand(start, ":please").done).toBe(true); expect(vimCommand(start, ":wat").done).toBe(false); expect(vimCommand(start, "").attempts).toBe(0);
  });
  it("wraps what the cow says, even one endless word", () => {
    const bubble = cowsay("a".repeat(90) + " fine", 20).split("\n");
    expect(Math.max(...bubble.map(line => line.length))).toBeLessThanOrEqual(31); expect(bubble.join("")).toContain("fine"); expect(cowsay("")).toContain("Moo");
  });
  it("is honest about simulated hardware", () => { expect(nvidiaSmi()).toMatch(/Simulated/); expect(new Set(nvidiaSmi().split("\n").filter(line => /^[+|]/.test(line)).map(line => line.length)).size).toBe(1); });
  it("reports the visitor's own numbers", () => { const text = fastfetch(era("spatial"), { width: 800, height: 600, threads: 8, uptime: 125_000 }); expect(text).toContain("800 x 600, 8 threads"); expect(text).toContain("2 min"); expect(text).toContain("Storm Spatial"); });
  it("answers some sudo and leaves the rest to the shell", () => { expect(sudo(["rm", "-rf", "/"])).toContain("read-only"); expect(sudo(["dance"])).toBeNull(); });
  it("lists hints for what is missing and names for what is found", () => { expect(relicList([])).not.toContain("Talking cow"); expect(relicList(["cow"])).toContain("[*] Talking cow"); });
  it("keeps the train on its rails", () => { expect(train(0).split("\n").length).toBe(train(1).split("\n").length); });
});
