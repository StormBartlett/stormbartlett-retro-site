import { ERA_EVENT, ERAS, type EraChange } from "../eras";
import type { HardwareId } from "../hardwareProfiles";
import { bentRect, flatten } from "../curvedScreen";
import { applyTheme, isDark } from "./theme";
import { DARK_BY_DEFAULT } from "./themeBoot";
import { prefersReducedMotion } from "./motion";

/** Room around a ghost so its drop shadow is wiped with it instead of being cut off. */
const HUD_BLEED = 20;
const SAMPLES = 24;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Height of the 3D scan line in viewport pixels from the top: the same curve as addPixelDissolve. */
export const scanLineY = (t: number, viewport: number) => viewport * (1 - (-.08 + 1.16 * smooth(t)));

/** How much of a box [top, top + height] the line has already passed at time t, in percent. */
export function wipedPercent(t: number, viewport: number, top: number, height: number) {
  return 100 * Math.min(1, Math.max(0, 1 - (scanLineY(t, viewport) - top) / Math.max(1, height)));
}

/** The time-warp dissolves in the same 7 px cells as the 3D one, in this many repaints. */
const CELL = 7, CELLS = 24, LEVELS = 9;
let cells: string[] = [];
/** One mask per step, each keeping the cells whose fixed random threshold is still ahead. Decoded early, so a step never flashes. */
function dissolveMasks() {
  if (cells.length) return cells;
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return cells;
  canvas.width = canvas.height = CELLS * CELL;
  cells = Array.from({ length: LEVELS }, (_, level) => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
      const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      if (noise - Math.floor(noise) > (level + 1) / (LEVELS + 1)) context.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
    const url = canvas.toDataURL(), image = new Image();
    image.src = url;
    return `url(${url})`;
  });
  return cells;
}
/** Dissolve step at time t: -1 before the first cell goes, LEVELS once all have. */
export const dissolveStep = (t: number) => Math.floor(smooth(t) * (LEVELS + 1)) - 1;

let ghosts: HTMLElement[] = [], frame = 0;
function clearGhosts() {
  cancelAnimationFrame(frame);
  ghosts.forEach(ghost => ghost.remove());
  ghosts = [];
}

const box = (className: string) => {
  const element = document.createElement("div");
  element.className = className;
  return element;
};

/** Whatever the visitor has scrolled. Asking every element for its position instead costs a layout and a walk at the worst moment. */
const scrolled = new Set<Element>();
const noteScroll = ({ target }: Event) => { for (const node of scrolled) if (!node.isConnected) scrolled.delete(node); if (target instanceof Element) scrolled.add(target); };

/** A frozen copy of one piece of interface, still wearing the generation it was built in. */
function freeze(element: HTMLElement, from: string, dark: boolean) {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.dataset.ghost = from;
  flatten(copy);
  if (dark) copy.dataset.ghostTheme = "dark";
  copy.querySelectorAll("[id]").forEach(node => node.removeAttribute("id"));
  // A cloned canvas is blank, and a cloned scroller starts at the top.
  const canvases = copy.querySelectorAll("canvas");
  element.querySelectorAll("canvas").forEach((canvas, i) => { try { canvases[i]?.getContext("2d")?.drawImage(canvas, 0, 0); } catch { /* A WebGL canvas may refuse; the copy lives under a second. */ } });
  const inside = [...scrolled].filter(node => element.contains(node) && node.scrollTop);
  const nodes = inside.length ? Array.from(element.querySelectorAll("*")) : [], places = inside.map(node => [nodes.indexOf(node), node.scrollTop] as const);
  return { copy, restoreScroll: () => { if (!places.length) return; const copies = copy.querySelectorAll("*"); for (const [i, top] of places) if (copies[i]) copies[i].scrollTop = top; } };
}

function wipe(element: HTMLElement, change: EraChange, dark: boolean, rect: DOMRect) {
  // The desktop of the glasses hangs in the air, page wide, so it is wiped like the rest of the page.
  const desktop = element.classList.contains("storm-desktop") && !element.dataset.air, parent = desktop ? element.parentElement : document.querySelector(".crt .content");
  if (!parent || !rect.width || !rect.height) return;
  const { copy, restoreScroll } = freeze(element, change.from, dark);
  const ghost = box(`era-ghost${desktop ? "" : " era-ghost-hud"}`), clip = box("era-ghost-clip"), hold = box("era-ghost-hold"), line = box("era-ghost-line");
  ghost.inert = true; ghost.setAttribute("aria-hidden", "true");
  const bleed = desktop ? 0 : HUD_BLEED;
  if (!desktop) {
    Object.assign(ghost.style, { left: `${rect.left - bleed}px`, top: `${rect.top - bleed}px`, width: `${rect.width + 2 * bleed}px`, height: `${rect.height + 2 * bleed}px` });
    Object.assign(copy.style, { position: "absolute", inset: `${bleed}px auto auto ${bleed}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: "0", transform: "none" });
  }
  // The live desktop takes its new size at once; its old look is stretched to match (ScreenPin sets the factors).
  else Object.assign(copy.style, { width: `${element.offsetWidth}px`, height: `${element.offsetHeight}px`, transformOrigin: "0 0", transform: "scale(var(--ghost-x,1),var(--ghost-y,1))" });
  hold.append(copy); clip.append(hold); ghost.append(clip, line);
  parent.append(ghost); ghosts.push(ghost);
  restoreScroll();
  const options: KeyframeAnimationOptions = { duration: change.duration, easing: "linear", fill: "forwards" };
  if (change.mode === "scan") {
    // Two opposite translations cancel exactly, so this wipe runs on the compositor.
    const steps = Array.from({ length: SAMPLES + 1 }, (_, i) => wipedPercent(i / SAMPLES, window.innerHeight, rect.top - bleed, rect.height + 2 * bleed));
    clip.animate(steps.map(p => ({ transform: `translateY(${-p}%)` })), options);
    hold.animate(steps.map(p => ({ transform: `translateY(${p}%)` })), options);
    line.animate(steps.map(p => ({ transform: `translateY(${-p}%)`, opacity: p > 0 && p < 100 ? 1 : 0 })), options);
    // Text without a panel behind it would show through its own ghost, so the new piece appears only below the line.
    if (!desktop || change.from === "spatial") {
      const now = element.getBoundingClientRect(), scale = element.offsetWidth ? now.width / element.offsetWidth : 1;
      element.animate(Array.from({ length: SAMPLES + 1 }, (_, i) => {
        const top = Math.min(now.height + bleed, Math.max(-bleed, scanLineY(i / SAMPLES, window.innerHeight) - now.top)) / (scale || 1);
        return { clipPath: `inset(${top}px ${-bleed}px ${-bleed}px)` };
      }), { ...options, fill: "none" });
    }
  } else {
    // Going back in time: the old interface breaks up into cells under a blue flash.
    line.remove();
    if (!desktop || change.from === "spatial") element.animate([{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1, offset: .62 }, { opacity: 1 }], { ...options, fill: "none" });
    if (desktop && element.classList.contains("embedded-screen")) {
      const flash = box("model-screen-fx model-screen-fx-warp");
      flash.style.animationDuration = `${change.duration}ms`;
      ghost.append(flash);
    }
  }
}

/** Where a visitor can go from here: one generation on, or back to the first. */
export function nextEras(from: HardwareId): HardwareId[] {
  const at = ERAS.findIndex(era => era.id === from);
  return [...new Set([ERAS[at + 1]?.id, ERAS[0].id])].filter(id => id && id !== from) as HardwareId[];
}
/** Quiet time before a rehearsal, how long it stays, and how visible it is (nothing at all is not painted). */
const REHEARSE_AFTER_MS = 2600, REHEARSE_FOR_MS = 320, UNSEEN = "0.004";

/**
 * Paints the interface once in the look of the generations a visitor can reach. The first paint of a look
 * loads its fonts and makes the browser compile its gradients and blurs, up to a second on a new
 * machine: better now than during the switch.
 */
function rehearse(era: HardwareId) {
  const parts = Array.from(document.querySelectorAll<HTMLElement>(".era-root:not([data-ghost])")).flatMap(element => {
    const parent = element.classList.contains("storm-desktop") ? element.parentElement : document.querySelector(".crt .content");
    if (!parent || !element.offsetWidth) return [];
    const { copy } = freeze(element, era, DARK_BY_DEFAULT[era]), holder = box("era-rehearsal");
    holder.inert = true; holder.setAttribute("aria-hidden", "true"); holder.style.opacity = UNSEEN;
    holder.append(copy); parent.append(holder);
    return [holder];
  });
  return () => parts.forEach(part => part.remove());
}

/**
 * Morphs the interface in step with the hardware. `storm-era` fires at the start of the switch,
 * just before `data-era` changes. The outgoing interface is copied, laid over the new one and
 * wiped away by the very line that dissolves the model.
 */
export function installEraMorph() {
  let timer = 0, waiting = 0, strike = () => {};
  const seen = new Set<HardwareId>();
  const plan = () => {
    window.clearTimeout(waiting); strike(); strike = () => {};
    const era = nextEras(root.dataset.era as HardwareId).find(id => !seen.has(id));
    if (!era || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    waiting = window.setTimeout(() => {
      if (document.hidden || root.dataset.morph) return plan();
      seen.add(era); strike = rehearse(era);
      waiting = window.setTimeout(plan, REHEARSE_FOR_MS);
    }, REHEARSE_AFTER_MS);
  };
  const root = document.documentElement;
  plan();
  const onEra = (event: Event) => {
    const change = (event as CustomEvent<EraChange>).detail, dark = isDark();
    window.clearTimeout(waiting); strike(); seen.add(change.to);
    window.clearTimeout(timer); clearGhosts(); delete root.dataset.morph;
    if (change.duration > 0 && !prefersReducedMotion() && typeof root.animate === "function") {
      // `data-era` still names the old generation: measure there, which is where the ghosts have to stand.
      const pieces = Array.from(document.querySelectorAll<HTMLElement>(".era-root:not([data-ghost])")).map(element => [element, bentRect(element) ?? element.getBoundingClientRect()] as const);
      root.dataset.era = change.to;
      for (const [element, rect] of pieces) wipe(element, change, dark, rect);
      if (change.mode !== "scan") {
        const masks = dissolveMasks(), start = performance.now();
        let shown = -1;
        const step = () => {
          const t = Math.min(1, (performance.now() - start) / change.duration), next = dissolveStep(t);
          if (next !== shown) {
            shown = next;
            for (const ghost of ghosts) {
              const clip = ghost.firstElementChild as HTMLElement;
              if (next >= LEVELS || !masks[next]) clip.style.visibility = "hidden";
              else { clip.style.setProperty("mask-image", masks[next]); clip.style.setProperty("-webkit-mask-image", masks[next]); }
            }
          }
          if (t < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      }
      root.dataset.morph = change.mode;
      timer = window.setTimeout(() => { clearGhosts(); delete root.dataset.morph; plan(); }, change.duration + 40);
    }
    applyTheme(change.to);
  };
  window.addEventListener(ERA_EVENT, onEra); document.addEventListener("scroll", noteScroll, { capture: true, passive: true });
  const warm = window.setTimeout(dissolveMasks, 2500);
  return () => { window.removeEventListener(ERA_EVENT, onEra); document.removeEventListener("scroll", noteScroll, true); scrolled.clear(); window.clearTimeout(timer); window.clearTimeout(warm); window.clearTimeout(waiting); strike(); clearGhosts(); };
}
