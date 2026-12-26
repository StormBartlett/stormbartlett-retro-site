import { afterEach, describe, expect, it, vi } from "vitest";
import { MODEL_BOOT_TEST, opensInModel, PRELOAD_BOOT_SCRIPT } from "./bootView";
import { HARDWARE_PROFILES } from "./hardwareProfiles";

const cases = [
  { mobile: true, storage: {}, search: "?renderer=webgpu", expected: true },
  { mobile: false, storage: { "nx-fullscreen": "1" }, search: "?renderer=webgl", expected: true },
  { mobile: true, storage: { "nx-mobile-view-mode": "desktop" }, search: "?renderer=bogus", expected: false },
  { mobile: false, storage: {}, search: "", expected: true },
  { mobile: false, storage: { "nx-fullscreen": "1" }, search: "", expected: false },
  { mobile: true, storage: {}, search: "", expected: true },
  { mobile: true, storage: { "nx-mobile-view-mode": "model" }, search: "", expected: true },
  { mobile: true, storage: { "nx-mobile-view-mode": "desktop" }, search: "", expected: false },
  { mobile: true, storage: {}, search: "?view=model", expected: true },
];

describe("boot view", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(cases)("inline script and module agree (%o)", ({ mobile, storage, search, expected }) => {
    const store = storage as Record<string, string>;
    const matchMedia = () => ({ matches: mobile });
    const localStorage = { getItem: (key: string) => store[key] ?? null };
    const location = { search };
    vi.stubGlobal("window", { matchMedia, localStorage, location });
    expect(opensInModel()).toBe(expected);
    const inline = new Function("matchMedia", "localStorage", "location", `return ${MODEL_BOOT_TEST};`);
    expect(inline(matchMedia, localStorage, location)).toBe(expected);
  });

  it.each([
    { boot: "model", era: "rgb", gpu: {}, search: "", files: ["studio-pc.glb", "aged-oak.webp", "desk.js", "desk_bg.wasm"] },
    { boot: "model", era: "classic", gpu: undefined, search: "", files: ["studio-mac.glb", "aged-oak.webp"] },
    { boot: "model", era: "spatial", gpu: {}, search: "?renderer=webgl", files: ["studio-glasses.glb", "aged-oak.webp"] },
    { boot: undefined, era: "classic", gpu: {}, search: "", files: [] },
  ])("preloads only what this visit's first frame needs (%o)", ({ boot, era, gpu, search, files }) => {
    const links: { href: string }[] = [];
    const page = { documentElement: { dataset: { boot, era } }, createElement: () => ({}), head: { appendChild: (link: { href: string }) => links.push(link) } };
    new Function("document", "localStorage", "location", "navigator", PRELOAD_BOOT_SCRIPT)(page, { getItem: () => null }, { search }, { gpu });
    expect(links.map(link => link.href.split("/").pop())).toEqual(files);
    // The same URL the loader asks for, or it would be fetched twice.
    if (files.length) expect(HARDWARE_PROFILES.map(profile => profile.asset)).toContain(links[0].href);
  });
});
