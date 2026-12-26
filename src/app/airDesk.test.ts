import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { airDesk, type Anchors } from "./airDesk";
import { reach, type AirView } from "./air";
import { OPEN_APP_EVENT } from "./openDesktopApp";

/** Square on, from the wearer's own place. */
const view = (w = 1512, h = 860): AirView => { const D = reach(h), f = 2 * D; return { matrix: [f / w, 0, 0, 0, 0, -f / h, 0, 0, 0, 0, -1, -1, 0, 0, D, D], eye: [0, 0, D], focal: D, width: w, height: h }; };
const anchors: Anchors = { tie: [-1000, 180, -1370], cup: [1000, 300, -1200], standing: false, pommel: 493, spread: 394 };
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const win = (id: string, z: number, front = false) => `<section class="window" data-app="${id}" aria-label="${id}" style="left:${z}px;top:44px;width:420px;height:300px;z-index:${z}" ${front ? "data-front" : ""}><header class="titlebar"><div class="title">${id}</div></header></section>`;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  document.body.innerHTML = `<div class="model-screen-html"><div class="storm-desktop"><main class="desktop">
    <button class="desktop-icon" data-id="bin" style="left:392px;top:44px"></button><button class="desktop-icon" data-id="terminal" style="left:272px;top:260px"></button><button class="desktop-icon" data-id="about" style="left:32px;top:44px"></button>
    <nav class="desktop-dock"><button title="terminal"></button><button title="preferences"></button></nav>${win("terminal", 12, true)}${win("preferences", 11)}</main></div></div>`;
});
afterEach(() => { airDesk.attach(false); vi.unstubAllGlobals(); });

describe("the desktop in the air", () => {
  it("hangs every window and app up without writing their places, and gives them back untouched", () => {
    const styles = () => Array.from(document.querySelectorAll<HTMLElement>(".window,.desktop-icon"), element => [element.style.left, element.style.top, element.style.width, element.style.height].join()), before = styles();
    airDesk.attach(true); airDesk.frame(view(), 1, anchors);
    expect($(".storm-desktop").dataset.air).toBe("on"); for (const element of document.querySelectorAll<HTMLElement>(".window,.desktop-icon")) expect(element.style.transform).toMatch(/^(translate|matrix)/);
    expect(styles()).toEqual(before);
    airDesk.attach(false);
    expect(styles()).toEqual(before); expect($(".storm-desktop").dataset.air).toBeUndefined(); for (const element of document.querySelectorAll<HTMLElement>(".window,.desktop-icon")) expect(element.style.transform).toBe("");
  });
  it("shows nothing until the cord runs out", () => { airDesk.attach(true); airDesk.frame(view(), 0, anchors); expect($(".storm-desktop").dataset.air).toBe("off"); expect($(".window").style.transform).toBe("scale(0)"); });
  it("keeps a worker at its thing while the view flies in and the cord changes length", () => {
    const place = (tie: Anchors["tie"][]) => { const bead = document.createElement("li"); airDesk.attach(true); airDesk.bead("files", bead); airDesk.send("files", "terminal"); tie.forEach((at, i) => airDesk.frame(view(), i === tie.length - 1 ? 1 : .5, { ...anchors, tie: at })); const { transform } = bead.style; airDesk.bead("files", null); airDesk.attach(false); return transform; };
    const straight = place([anchors.tie]); expect(straight).toMatch(/^translate/); expect(place([[-300, 90, -300], [-600, 120, -800], anchors.tie])).toBe(straight);
  });
  it("lends a tag only to an open window that has none of its own", () => { airDesk.attach(true); airDesk.frame(view(), 1, anchors); expect(Array.from(document.querySelectorAll<HTMLElement>("[data-tag]"), tag => tag.title)).toEqual(["preferences"]); });
  it("opens an app with one click, as the keyboard does", () => {
    airDesk.attach(true); const keyed = vi.fn(); $('[data-id="terminal"]').addEventListener("click", event => { if (event.detail === 0) keyed(); });
    $('[data-id="terminal"]').dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })); expect(keyed).toHaveBeenCalledTimes(1);
  });
  it("moves a window by its title bar in the room, not on the desktop, and brings it to the front", () => {
    const opened: string[] = [], listen = (event: Event) => opened.push((event as CustomEvent<{ id: string }>).detail.id), desktop = vi.fn();
    window.addEventListener(OPEN_APP_EVENT, listen); airDesk.attach(true); airDesk.frame(view(), 1, anchors);
    const back = $('[data-app="preferences"]'), { left } = back.style, bar = back.querySelector<HTMLElement>(".titlebar")!; bar.addEventListener("pointerdown", desktop);
    bar.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, clientX: 900, clientY: 300 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 800, clientY: 340 })); window.dispatchEvent(new PointerEvent("pointerup", {}));
    expect(desktop).not.toHaveBeenCalled(); expect(opened).toEqual(["preferences"]); expect(back.style.left).toBe(left);
    window.removeEventListener(OPEN_APP_EVENT, listen);
  });
});
