import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

type Eggs = typeof import("./eggs");
let eggs: Eggs;
const KEY = "storm-eggs-v1";
beforeEach(async () => { localStorage.clear(); vi.resetModules(); eggs = await import("./eggs"); });
afterEach(() => localStorage.clear());

describe("relics", () => {
  it("records a discovery once, announces it and keeps it for the next visit", async () => {
    const seen: string[] = [], listen = (event: Event) => seen.push((event as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(eggs.EGG_EVENT, listen);
    expect(eggs.findEgg("cow")).toBe(true); expect(eggs.findEgg("cow")).toBe(false);
    window.removeEventListener(eggs.EGG_EVENT, listen);
    expect(seen).toEqual(["cow"]);
    vi.resetModules();
    expect((await import("./eggs")).foundEggs()).toEqual(["cow"]);
  });
  it("survives damaged or outdated storage", async () => {
    for (const [stored, expected] of [["{broken", []], ['"cow"', []], ['["cow","__proto__","gone",4,"cow"]', ["cow"]]] as const) {
      localStorage.setItem(KEY, stored); vi.resetModules();
      expect((await import("./eggs")).foundEggs()).toEqual(expected);
    }
  });
  it("can be hidden again", () => { eggs.findEgg("cow"); eggs.resetEggs(); expect(eggs.foundEggs()).toEqual([]); expect(localStorage.getItem(KEY)).toBeNull(); });
  it("gives the reward without the eggs that depend on luck", () => {
    expect(eggs.EGG_IDS.length).toBeGreaterThan(12); expect(eggs.REQUIRED_EGGS).not.toContain("owl");
    expect(eggs.allEggsFound(eggs.REQUIRED_EGGS)).toBe(true); expect(eggs.allEggsFound(eggs.REQUIRED_EGGS.slice(1))).toBe(false);
  });
  it("has a name and a hint for every egg, and no hint that is just the name", () => {
    for (const id of eggs.EGG_IDS) { const { name, hint } = eggs.egg(id); expect(name.length).toBeGreaterThan(2); expect(hint.length).toBeGreaterThan(10); expect(hint).not.toContain(name); }
  });
  it("draws every relic on a square of ten", () => {
    const source = resolve(process.cwd(), "src/app/relics/relicArt.tsx");
    expect(existsSync(source)).toBe(true);
    for (const [, id, rows] of readFileSync(source, "utf8").matchAll(/^ {2}(\w+): \{ a:.*rows: "([^"]+)"/gm)) for (const row of rows.split("/")) expect(row.length, id).toBe(10);
  });
});
