import type { Site } from "./agents";
import { deskStatus } from "./deskStatus";

const opened = new Set<string>();
/** The windows on the live desktop, not on the frozen copy that a change of year wipes away. */
export const liveWindows = () => Array.from(document.querySelectorAll<HTMLElement>(".storm-desktop:not([data-ghost]) .window[data-app]:not([data-min])"));

/** What is on the desktop and the desk now, read from the page itself, for the agents and the voice control. */
export function lookAround(): Omit<Site, "tidied"> {
  const nodes = liveWindows(), title = (win: HTMLElement | undefined) => win?.querySelector(".title")?.textContent?.trim() ?? "";
  nodes.forEach(win => opened.add(win.dataset.app!));
  return {
    windows: nodes.map(win => ({ id: win.dataset.app!, title: title(win) })), front: title(nodes.find(win => win.hasAttribute("data-front"))) || null,
    cup: deskStatus.cup, opened: [...opened],
  };
}
