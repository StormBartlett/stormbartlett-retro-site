import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/image", () => ({ default: () => null }));
import DesktopOS from "./DesktopOS";
import { FullscreenProvider } from "./FullscreenContext";
import { setEra } from "./eras";
import { openDesktopApp } from "./openDesktopApp";
import { FOLDER_STORAGE_KEY, type DesktopFolders } from "./desktopFiles";

let host: HTMLDivElement, root: Root;
const mount = async (variant?: "portrait" | "landscape") => {
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root.render(<FullscreenProvider><DesktopOS mobileVariant={variant} /></FullscreenProvider>); });
};
const unmount = () => { act(() => root.unmount()); host.remove(); };
const icon = (id: string) => host.querySelector(`.desktop-icon[data-id="${id}"]`);
const folders = () => JSON.parse(localStorage.getItem(FOLDER_STORAGE_KEY)!) as DesktopFolders;
const store = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
/** Stores the state left by dragging a project file out onto the desktop. */
const moveFileToDesktop = () => {
  const stored = folders(), item = stored.projects.items.find(entry => entry.id === "project-notetime")!;
  stored.projects.items = stored.projects.items.filter(entry => entry.id !== item.id); store(FOLDER_STORAGE_KEY, stored);
  store("nx-icons", [...JSON.parse(localStorage.getItem("nx-icons")!), { id: item.id, label: item.label, app: item.app, x: 300, y: 300 }]);
};
const ICONS = ["about", "projects", "activity", "skills", "skills-md", "terminal"];
const shown = () => Array.from(host.querySelectorAll<HTMLElement>(".desktop-icon"), element => element.dataset.id);

beforeEach(() => { localStorage.clear(); vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); });
afterEach(() => { unmount(); localStorage.clear(); vi.unstubAllGlobals(); });

describe("desktop file persistence", () => {
  it("keeps a file moved out of a folder through a reload, on a phone too", async () => {
    await mount(); moveFileToDesktop();
    unmount(); await mount();
    expect(icon("project-notetime")?.textContent).toContain("Noteception"); expect(folders().projects.items.some(entry => entry.id === "project-notetime")).toBe(false);
    unmount(); await mount("portrait");
    expect(shown()).toEqual([...ICONS, "project-notetime", "bin"]);
  });

  it("does not bring back an icon that was moved into a folder", async () => {
    await mount();
    const stored = folders(); stored.projects.items.push({ id: "terminal", label: "Terminal", app: "terminal", x: 20, y: 120 }); store(FOLDER_STORAGE_KEY, stored);
    unmount(); await mount();
    expect(icon("terminal")).toBeNull();
  });

  it("keeps a custom folder and its contents when a saved layout has lost its icon", async () => {
    await mount();
    const stored = folders(); stored["desk-folder-1"] = { label: "Mine", items: [stored.projects.items.pop()!] }; store(FOLDER_STORAGE_KEY, stored);
    unmount(); await mount();
    expect(icon("desk-folder-1")?.textContent).toContain("Mine"); expect(folders()["desk-folder-1"].items).toHaveLength(1);
  });

  it("opens a visit from before the games went, without empty icons or lost folders", async () => {
    const old = (id: string, app: string, x: number, y: number, type?: string) => ({ id, label: id, app, x, y, type });
    store("nx-icons", [old("about", "about-portfolio", 32, 44), old("calculator", "calculator", 32, 260), old("games", "games", 392, 152, "folder"), old("terminal", "terminal", 272, 260), old("desk-folder-a", "desk-folder-a", 600, 300, "folder"), old("copy-1", "snake", 500, 300)]);
    store("nx-trash", [old("pixel-studio", "pixel-studio", 20, 20), old("skills", "skills", 20, 120)]);
    store("storm-eggs-v1", ["cow"]);
    store(FOLDER_STORAGE_KEY, { blog: { label: "Blog", items: [] }, projects: { label: "Projects", items: [{ ...old("project-notetime", "project-notetime", 20, 20), label: "NoteTime.txt" }, old("game-snake", "snake", 120, 20)] },
      games: { label: "Games", items: [old("game-mossblade", "mossblade", 20, 20), old("desk-folder-b", "desk-folder-b", 20, 120, "folder"), old("project-fallingsand", "project-fallingsand", 120, 20)] }, playground: { label: "Playground", items: [old("cabinet-terminal", "terminal", 20, 20)] },
      "desk-folder-a": { label: "Mine", items: [old("game-snake-2", "snake", 20, 20), old("copy-2", "skills", 20, 120)] }, "desk-folder-b": { label: "Inside Games", items: [] } });
    await mount();
    expect(shown().sort()).toEqual(["about", "activity", "bin", "desk-folder-a", "desk-folder-b", "project-fallingsand", "projects", "skills-md", "terminal"]);
    // The old places had holes in them, so the site's icons take the new ones.
    expect((icon("terminal") as HTMLElement).style.left).toBe("152px");
    expect(Object.keys(folders()).sort()).toEqual(["desk-folder-a", "desk-folder-b", "projects"]);
    expect(folders()["desk-folder-a"].items.map(item => item.id)).toEqual(["copy-2"]); expect(folders().projects.items.map(item => item.id)).toEqual(["project-notetime"]); expect(folders().projects.items[0].label).toBe("Noteception.txt");
    expect(JSON.parse(localStorage.getItem("nx-trash")!).map((item: { id: string }) => item.id)).toEqual(["skills"]); expect(localStorage.getItem("storm-eggs-v1")).toBeNull();
  });

  it("cleans up icons without touching folders, contents or the Trash", async () => {
    await mount(); const stored = folders(); stored["desk-folder-reset"] = { label: "Keep", items: [stored.projects.items.pop()!] }; store(FOLDER_STORAGE_KEY, stored);
    store("nx-icons", [{ id: "about", label: "About Storm", app: "about-portfolio", x: 600, y: 300 }]); store("nx-trash", [{ id: "terminal", label: "Terminal", app: "terminal", x: 20, y: 20 }]);
    unmount(); await mount(); expect((icon("about") as HTMLElement).style.left).toBe("600px");
    act(() => Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(button => button.textContent === "Clean Up Icons")!.click());
    expect((icon("about") as HTMLElement).style.left).toBe("32px"); expect((icon("desk-folder-reset") as HTMLElement).style.left).toBe("272px");
    expect(folders()["desk-folder-reset"].items).toHaveLength(1); expect(JSON.parse(localStorage.getItem("nx-trash")!)).toHaveLength(1); expect(icon("terminal")).toBeNull();
  });
  it("ignores a stored desktop shortcut to something that is not an app", async () => {
    await mount();
    localStorage.setItem("nx-icons", JSON.stringify([{ id: "evil", label: "Evil", app: "injected", x: 20, y: 20 }]));
    unmount(); await mount();
    expect(icon("evil")).toBeNull();
    expect(icon("about")).not.toBeNull();
  });
});

describe("generations on the desktop", () => {
  const button = (selector: string, text: string) => Array.from(host.querySelectorAll<HTMLElement>(selector)).find(element => element.textContent?.includes(text))!;
  afterEach(() => { act(() => setEra("classic")); });

  it("changes the skin without closing a window, and shows no way to change the year", async () => {
    await mount();
    act(() => { openDesktopApp("skills-md"); });
    const skills = host.querySelector('[data-app="skills-md"]');
    act(() => button("nav button", "testing").click());
    act(() => setEra("laptop"));
    expect(document.documentElement.dataset.era).toBe("laptop");
    expect(host.querySelector('[data-app="skills-md"]')).toBe(skills);
    expect(skills?.querySelector('[aria-current="page"]')?.textContent).toContain("testing");
    act(() => setEra("rgb"));
    const controls = Array.from(host.querySelectorAll("button,a"), element => element.textContent).join("|");
    expect(controls).not.toMatch(/1984|2001|2026|2029/);
  });

  it("gives every window all three buttons; a minimized one comes back from the dock", async () => {
    await mount();
    act(() => { openDesktopApp("terminal"); });
    const terminal = host.querySelector<HTMLElement>('[data-app="terminal"]')!;
    for (const name of ["btn-close", "btn-min", "btn-zoom"]) expect(terminal.querySelectorAll(`.${name}`)).toHaveLength(1);
    act(() => terminal.querySelector<HTMLElement>(".btn-min")!.click()); expect(terminal.hasAttribute("data-min")).toBe(true);
    act(() => host.querySelector<HTMLElement>('.desktop-dock [aria-label="Terminal, open"]')!.click()); expect(terminal.hasAttribute("data-min")).toBe(false);
    act(() => terminal.querySelector<HTMLElement>(".btn-close")!.click()); expect(host.querySelector('[data-app="terminal"]')).toBeNull();
  });

  it("says whose desktop it is once: in the About window, or on a phone's desktop", async () => {
    await mount();
    expect(host.querySelector(".desktop-signature")).toBeNull();
    act(() => { openDesktopApp("about-portfolio"); });
    const about = host.querySelector(".about-portfolio")!;
    expect(about.textContent).toContain("Software developer"); expect(about.textContent).toContain("agentic systems");
    for (const link of ["https://github.com/stormbartlett", "https://www.linkedin.com/in/stormbartlett/"]) expect(about.querySelector(`a[href="${link}"]`)).not.toBeNull();
    unmount(); await mount("portrait");
    expect(host.querySelector(".desktop-signature nav")!.textContent).toBe("AboutProjectsSkillsGitHubLinkedIn");
  });
});

describe("the desktop's own menu", () => {
  const press = (target: Element, type: string, init: PointerEventInit = {}) => act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", ...init })); });
  const ask = (target: Element) => { const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }); act(() => { target.dispatchEvent(event); }); return event.defaultPrevented; };
  const open = () => host.querySelector(".context-menu")?.textContent ?? null;
  const right = { button: 2, buttons: 2 }, desktop = () => host.querySelector(".desktop")!;

  it("opens on a right click on the desktop, an icon or the Trash", async () => {
    await mount();
    press(desktop(), "pointerdown", right); expect(ask(desktop())).toBe(true); press(desktop(), "pointerup", right); expect(open()).toContain("New Folder");
    press(icon("about")!, "pointerdown", right); ask(icon("about")!); press(icon("about")!, "pointerup", right); expect(open()).toContain("Move to Trash");
    press(icon("bin")!, "pointerdown", right); ask(icon("bin")!); press(icon("bin")!, "pointerup", right); expect(open()).toBe("OpenPut Back AllEmpty Trash");
  });

  it("opens for Ctrl and a click on a Mac, and does not start to move the icon", async () => {
    await mount(); const about = icon("about") as HTMLElement;
    press(about, "pointerdown", { ctrlKey: true, buttons: 1 }); ask(about); expect(open()).toContain("Open");
    press(about, "pointermove", { clientX: 90, clientY: 90 }); expect(about.classList.contains("dragging")).toBe(false);
  });

  it("stays shut while the left button holds or drags something", async () => {
    await mount(); const about = icon("about")!; document.elementsFromPoint = () => [];
    press(about, "pointerdown", { buttons: 1 }); expect(ask(about)).toBe(true); expect(open()).toBeNull();
    press(about, "pointermove", { clientX: 90, clientY: 90, buttons: 1 }); ask(desktop()); expect(open()).toBeNull();
    press(about, "pointerup"); ask(desktop()); expect(open()).toBeNull();
  });

  it("never opens from inside a window, whatever the window does with the event", async () => {
    await mount(); act(() => { openDesktopApp("skills-md"); });
    const inside = host.querySelector('[data-app="skills-md"] article')!;
    press(inside, "pointerdown", right); expect(ask(inside)).toBe(false); expect(open()).toBeNull();
  });

  it("takes a finger that rests, not one that moves, nor two", async () => {
    await mount(); const touch = { pointerType: "touch", button: 0, buttons: 1 };
    press(desktop(), "pointerdown", touch); press(desktop(), "pointermove", { ...touch, clientX: 30 }); ask(desktop()); expect(open()).toBeNull(); press(desktop(), "pointerup", touch);
    press(desktop(), "pointerdown", touch); press(desktop(), "pointerdown", { ...touch, pointerId: 2 }); ask(desktop()); expect(open()).toBeNull(); press(desktop(), "pointerup", touch); press(desktop(), "pointerup", { ...touch, pointerId: 2 });
    press(desktop(), "pointerdown", touch); ask(desktop()); expect(open()).toContain("New Folder");
  });
});
