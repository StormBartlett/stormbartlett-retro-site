import { describe, expect, it } from "vitest";
import { createWordMatcher, isNight, KEYBOARD_APPS, wantsKeys } from "./eggKeys";

const feed = (match: ReturnType<typeof createWordMatcher<string>>, keys: (string | [string, number])[]) => {
  let now = 0; const hits: string[] = [];
  for (const entry of keys) { const [key, gap] = typeof entry === "string" ? [entry, 100] : entry; now += gap; const hit = match(key, now); if (hit) hits.push(hit); }
  return hits;
};

describe("typed words", () => {
  it("finds a word inside other typing, in any case, and starts afresh after it", () => {
    expect(feed(createWordMatcher(["storm", "hello"]), [..."xxSTorm"])).toEqual(["storm"]);
    expect(feed(createWordMatcher(["storm"]), [..."stormstorm"])).toEqual(["storm", "storm"]);
    expect(feed(createWordMatcher(["storm"]), [..."ststorm"])).toEqual(["storm"]);
  });
  it("forgets after a pause or a named key, but not after Shift", () => {
    expect(feed(createWordMatcher(["storm"]), [..."sto", ["r", 3000], "m"])).toEqual([]);
    expect(feed(createWordMatcher(["storm"]), [..."sto", "Enter", "r", "m"])).toEqual([]);
    expect(feed(createWordMatcher(["storm"]), ["Shift", ..."sto", "Shift", "r", "m"])).toEqual(["storm"]);
  });
  it("prefers the longer of two words that end together", () => { expect(feed(createWordMatcher(["low", "yellow"]), [..."yellow"])).toEqual(["low", "yellow"].slice(1)); });
  it("leaves fields, editors, dialogs and games alone", () => {
    document.body.innerHTML = '<input><textarea></textarea><div contenteditable="true"><p id="p">a</p></div><div role="dialog"><button id="d">x</button></div><canvas tabindex="0"></canvas><button id="b">x</button>';
    for (const field of ["input", "textarea", "#p", "#d", "canvas"]) expect(wantsKeys(document.querySelector(field)), field).toBe(true);
    expect(wantsKeys(document.querySelector("#b"))).toBe(false); expect(wantsKeys(document.body)).toBe(false); expect(wantsKeys(null)).toBe(false);
    expect(KEYBOARD_APPS.has("snake")).toBe(true); expect(KEYBOARD_APPS.has("finder")).toBe(false);
  });
  it("knows the middle of the night", () => { expect(isNight(new Date(2026, 0, 1, 3))).toBe(true); expect(isNight(new Date(2026, 0, 1, 5))).toBe(false); expect(isNight(new Date(2026, 0, 1, 23))).toBe(false); });
});
