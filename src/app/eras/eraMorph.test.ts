import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setEra } from "../eras";
import { changeEra, ERA_REQUEST_EVENT } from "./eraSwitch";
import { dissolveStep, installEraMorph, nextEras, wipedPercent } from "./eraMorph";
import { applyTheme, isDark, setDark } from "./theme";
import { DARK_BY_DEFAULT, THEME_BOOT_SCRIPT, THEME_STORAGE_KEY } from "./themeBoot";
import { HARDWARE_STORAGE_KEY } from "../hardwareProfiles";

const root = document.documentElement;
let stop: () => void;
beforeEach(() => { localStorage.clear(); root.dataset.era = "classic"; root.className = ""; setEra("classic"); stop = installEraMorph(); });
afterEach(() => { stop(); document.body.innerHTML = ""; vi.useRealTimers(); vi.restoreAllMocks(); });

describe("scan wipe", () => {
  it("keeps a piece whole until the line reaches it, then clears it from the bottom up", () => {
    expect(wipedPercent(0, 900, 800, 60)).toBe(0);
    expect(wipedPercent(1, 900, 20, 60)).toBe(100);
    const selector = wipedPercent(.4, 900, 800, 60), button = wipedPercent(.4, 900, 20, 60);
    expect(selector).toBe(100); expect(button).toBe(0);
  });
  it("dissolves in order and always finishes", () => {
    const steps = Array.from({ length: 21 }, (_, i) => dissolveStep(i / 20));
    expect(steps[0]).toBe(-1); expect(steps).toEqual([...steps].sort((a, b) => a - b)); expect(steps.at(-1)).toBeGreaterThanOrEqual(9);
  });
});

describe("theme per generation", () => {
  it("starts each generation in its own light and remembers a change for that one only", () => {
    applyTheme("classic"); expect(isDark()).toBe(false);
    applyTheme("rgb"); expect(isDark()).toBe(true);
    setDark("rgb", false); applyTheme("spatial"); expect(isDark()).toBe(true);
    applyTheme("rgb"); expect(isDark()).toBe(false);
    localStorage.setItem(THEME_STORAGE_KEY, "{broken"); applyTheme("laptop"); expect(isDark()).toBe(DARK_BY_DEFAULT.laptop);
  });
  it("agrees with the inline script that runs before the first paint", () => {
    const boot = () => { new Function(THEME_BOOT_SCRIPT)(); return isDark(); };
    for (const era of ["classic", "laptop", "rgb", "spatial"] as const) for (const saved of [null, true, false]) {
      localStorage.clear(); if (saved !== null) localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ [era]: saved }));
      root.dataset.era = era; applyTheme(era); const live = isDark(); root.className = "";
      expect(boot(), `${era} ${saved}`).toBe(live);
    }
  });
});

describe("changing generation", () => {
  const piece = () => {
    const parent = document.createElement("div"), desktop = document.createElement("div");
    desktop.className = "era-root storm-desktop"; desktop.innerHTML = '<main id="desktop"><button>Work</button></main>';
    parent.append(desktop); document.body.append(parent);
    desktop.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, x: 0, y: 0, width: 800, height: 600, toJSON() {} });
    return { parent, desktop };
  };
  it("wipes away an inert copy of the old skin and leaves the live desktop alone", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    HTMLElement.prototype.animate ??= (() => ({})) as unknown as typeof HTMLElement.prototype.animate;
    const { parent, desktop } = piece();
    setEra("laptop", "scan", 760);
    const ghost = parent.querySelector<HTMLElement>(".era-ghost")!;
    expect(ghost.querySelector<HTMLElement>(".storm-desktop")!.dataset.ghost).toBe("classic");
    expect(ghost.querySelector("[id]")).toBeNull();
    expect(parent.firstElementChild).toBe(desktop); expect(root.dataset.era).toBe("laptop");
    vi.advanceTimersByTime(900); expect(parent.querySelector(".era-ghost")).toBeNull();
    vi.unstubAllGlobals();
  });
  it("knows the two ways out of every generation: one step on, or all the way back to 1984", () => {
    expect((["classic", "laptop", "rgb", "spatial"] as const).map(nextEras)).toEqual([["laptop"], ["rgb", "classic"], ["spatial", "classic"], ["classic"]]);
  });
  it("paints the next look once, unseen, while nothing happens, and cleans up", () => {
    stop(); vi.useFakeTimers(); stop = installEraMorph();
    const { parent, desktop } = piece(); Object.defineProperty(desktop, "offsetWidth", { value: 800 });
    vi.advanceTimersByTime(2650);
    const rehearsal = parent.querySelector<HTMLElement>(".era-rehearsal")!;
    expect(rehearsal.querySelector<HTMLElement>(".storm-desktop")!.dataset.ghost).toBe("laptop"); expect(rehearsal.inert).toBe(true);
    vi.advanceTimersByTime(8000); expect(parent.children).toHaveLength(1);
  });
  it("keeps a scrolled window where it was in the copy", () => {
    vi.useFakeTimers(); vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    HTMLElement.prototype.animate ??= (() => ({})) as unknown as typeof HTMLElement.prototype.animate;
    const { parent, desktop } = piece(), body = document.createElement("div"); body.className = "window-body"; desktop.append(body);
    body.scrollTop = 42; body.dispatchEvent(new Event("scroll"));
    setEra("laptop", "scan", 760);
    expect(parent.querySelector<HTMLElement>(".era-ghost .window-body")!.scrollTop).toBe(42); vi.unstubAllGlobals();
  });
  it("changes at once when the switch has no duration", () => {
    const { parent } = piece(); setEra("rgb"); expect(parent.querySelector(".era-ghost")).toBeNull(); expect(isDark()).toBe(true);
  });
  it("saves a choice made on the flat desktop for the 3D desk, and lets the desk lead when it is on screen", () => {
    const asked: string[] = [], listen = (event: Event) => { asked.push((event as CustomEvent<{ id: string }>).detail.id); };
    window.addEventListener(ERA_REQUEST_EVENT, listen);
    changeEra("laptop", "classic", false);
    expect(root.dataset.era).toBe("laptop"); expect(localStorage.getItem(HARDWARE_STORAGE_KEY)).toBe("laptop");
    changeEra("rgb", "laptop", true);
    expect(root.dataset.era).toBe("laptop"); expect(asked).toEqual(["laptop", "rgb"]);
    window.removeEventListener(ERA_REQUEST_EVENT, listen);
  });
});
