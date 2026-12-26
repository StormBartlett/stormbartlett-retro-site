import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/dynamic", () => ({ default: () => () => null }));
const heard = vi.hoisted(() => ({ can: true, listener: null as null | import("./voice").Listener, stop: vi.fn(), cancel: vi.fn(), listen: vi.fn() }));
vi.mock("./voice", () => ({ canListen: () => heard.can, listen: heard.listen }));
import VoiceControl from "./VoiceControl";
import { OPEN_APP_EVENT } from "./openDesktopApp";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLElement; const level = vi.fn(), opened: string[] = [];
const note = (event: Event) => { opened.push((event as CustomEvent<{ id: string }>).detail.id); };
const mount = () => act(() => root.render(<VoiceControl model onLevel={level} onToggleView={() => {}}/>));
const mic = () => host.querySelector<HTMLButtonElement>(".voice-mic")!, field = () => host.querySelector<HTMLInputElement>("input"), pane = () => host.querySelector(".voice-pane");
const type = (value: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value); field()!.dispatchEvent(new Event("input", { bubbles: true })); });
const submit = () => act(() => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const press = (type: string) => act(() => { mic().dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { button: 0 })); });
beforeEach(() => {
  vi.useFakeTimers(); heard.can = true; heard.stop.mockClear(); heard.cancel.mockClear(); opened.length = 0;
  heard.listen.mockReset().mockImplementation((listener: import("./voice").Listener) => { heard.listener = listener; return { stop: heard.stop, cancel: () => { heard.cancel(); listener.end("cancelled", ""); } }; });
  host = document.body.appendChild(document.createElement("div")); root = createRoot(host); window.addEventListener(OPEN_APP_EVENT, note);
});
afterEach(() => { act(() => root.unmount()); host.remove(); window.removeEventListener(OPEN_APP_EVENT, note); vi.useRealTimers(); });

describe("the voice control", () => {
  it("does not touch the microphone before the click", () => { mount(); expect(heard.listen).not.toHaveBeenCalled(); act(() => mic().click()); expect(heard.listen).toHaveBeenCalledTimes(1); });
  it("shows the words live, then does what was said", () => {
    mount(); act(() => mic().click()); act(() => { heard.listener!.start(false); heard.listener!.words("show me the"); });
    expect(field()!.value).toBe("show me the"); expect(host.textContent).toContain("Your browser turns speech into text");
    act(() => heard.listener!.end("heard", "show me the projects")); expect(opened).toEqual(["projects"]); expect(host.textContent).toContain("3 projects");
  });
  it("ends the sentence on a second click, and on letting go after a long press", () => {
    mount(); act(() => mic().click()); act(() => mic().click()); expect(heard.stop).toHaveBeenCalledTimes(1); act(() => heard.listener!.end("quiet", ""));
    press("pointerdown"); act(() => { vi.advanceTimersByTime(400); }); expect(heard.listen).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new Event("pointerup")); }); act(() => mic().click()); expect(heard.stop).toHaveBeenCalledTimes(2); expect(heard.listen).toHaveBeenCalledTimes(2);
  });
  it("gives Escape to the listening first, then to the pane, and never to the glasses", () => {
    mount(); act(() => mic().click()); const glasses = vi.fn(); window.addEventListener("keydown", glasses);
    const escape = () => act(() => { window.document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); });
    escape(); expect(heard.cancel).toHaveBeenCalled(); expect(pane()).not.toBeNull(); escape(); expect(pane()).toBeNull(); expect(glasses).not.toHaveBeenCalled(); window.removeEventListener("keydown", glasses);
  });
  it("takes typed words in the same field, and says why when the microphone is refused", () => {
    mount(); act(() => mic().click()); act(() => heard.listener!.end("denied", "")); expect(host.textContent).toContain("The microphone is blocked for this page. You can type instead.");
    type("open the terminal"); submit(); expect(opened).toEqual(["terminal"]);
  });
  it("is a plain field where the browser cannot listen", () => { heard.can = false; mount(); act(() => mic().click()); expect(heard.listen).not.toHaveBeenCalled(); expect(document.activeElement).toBe(field()); type("projects"); submit(); expect(opened).toEqual(["projects"]); });
});
