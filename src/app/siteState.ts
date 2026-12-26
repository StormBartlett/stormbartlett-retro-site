import { deskStatus } from "./deskStatus";

export type Site = {
  windows: { id: string; title: string }[]; /** Front window's title. */ front: string | null;
  cup: { level: number; heat: number; stirred: boolean } | null;
  /** Ids of everything opened during this visit. */
  opened: readonly string[];
};

const opened = new Set<string>();
/** The windows on the live desktop, not on the frozen copy that a change of year wipes away. */
export const liveWindows = () => Array.from(document.querySelectorAll<HTMLElement>(".storm-desktop:not([data-ghost]) .window[data-app]:not([data-min])"));

/** What is on the desktop and the desk now, read from the page itself, for the voice control. */
export function lookAround(): Site {
  const nodes = liveWindows(), title = (win: HTMLElement | undefined) => win?.querySelector(".title")?.textContent?.trim() ?? "";
  nodes.forEach(win => opened.add(win.dataset.app!));
  return {
    windows: nodes.map(win => ({ id: win.dataset.app!, title: title(win) })), front: title(nodes.find(win => win.hasAttribute("data-front"))) || null,
    cup: deskStatus.cup, opened: [...opened],
  };
}
