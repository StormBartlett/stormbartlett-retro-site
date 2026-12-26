import { createLocalCoordinateMetrics } from "../desktopCoordinates";
import { prefersReducedMotion } from "./motion";

/** Where the visitor last pressed: a window grows out of the icon or menu item that opened it. */
let press: { x: number; y: number; at: number } | null = null;
if (typeof window !== "undefined") window.addEventListener("pointerdown", event => { press = { x: event.clientX, y: event.clientY, at: performance.now() }; }, true);

const ZOOM_RECTS = 7;

/** System 1's zoom: a flick book of outlines between the icon and the window. No scaling, only rectangles. */
function zoomRects(element: HTMLElement, desktop: HTMLElement, from: { x: number; y: number }) {
  const to = { left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight };
  const start = { left: from.x - 24, top: from.y - 24, width: 48, height: 48 }, step = 34;
  for (let i = 0; i < ZOOM_RECTS; i++) {
    const t = (i + 1) / (ZOOM_RECTS + 1), rect = document.createElement("i");
    rect.className = "zoom-rect";
    for (const side of ["left", "top", "width", "height"] as const) rect.style[side] = `${Math.round(start[side] + (to[side] - start[side]) * t)}px`;
    desktop.append(rect);
    rect.animate([{ opacity: 1 }, { opacity: 1 }], { delay: i * step, duration: step * 3, fill: "none" }).finished.finally(() => rect.remove());
  }
  element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: step * (ZOOM_RECTS + 1) });
}

export function openingMotion(element: HTMLElement) {
  const desktop = element.closest<HTMLElement>(".desktop");
  if (!desktop || typeof element.animate !== "function" || prefersReducedMotion()) return;
  const recent = press && performance.now() - press.at < 1200 ? createLocalCoordinateMetrics(desktop).clientToLocal(press.x, press.y) : null;
  const era = document.documentElement.dataset.era;
  if (era === "classic") { if (recent) zoomRects(element, desktop, recent); return; }
  if (era === "rgb") {
    // Opacity only: on the curved monitor the window's transform is what holds it on the glass.
    element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110 });
    return;
  }
  if (era === "spatial") {
    // In the room a window comes off its tag on the cord (airDesk.ts).
    if (desktop.closest("[data-air]")) return;
    // Condenses out of light: a bright haze where it was asked for gathers into a pane.
    const dx = recent ? (recent.x - element.offsetLeft - element.offsetWidth / 2) * .3 : 0, dy = recent ? (recent.y - element.offsetTop - element.offsetHeight / 2) * .3 : 40;
    element.animate([
      { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(.72)`, filter: "brightness(3) blur(22px)" },
      { opacity: .9, transform: `translate(${dx * .2}px,${dy * .2}px) scale(.97)`, filter: "brightness(1.7) blur(6px)", offset: .45 },
      { opacity: 1, transform: "none", filter: "brightness(1) blur(0)" },
    ], { duration: 560, easing: "cubic-bezier(.16,1,.3,1)" });
    return;
  }
  // The genie: pours out of its icon (or the dock) as a narrow neck, then opens to full width.
  const from = recent ?? { x: desktop.clientWidth / 2, y: desktop.clientHeight };
  const dx = Math.round(from.x - (element.offsetLeft + element.offsetWidth / 2)), dy = Math.round(from.y - (element.offsetTop + element.offsetHeight / 2));
  const neck = dy >= 0;
  element.animate([
    { opacity: .2, transform: `translate(${dx}px,${dy}px) scale(.06,.05)`, clipPath: neck ? "polygon(20% 0,80% 0,56% 100%,44% 100%)" : "polygon(44% 0,56% 0,80% 100%,20% 100%)" },
    { opacity: 1, transform: `translate(${dx * .55}px,${dy * .42}px) scale(.42,.7)`, clipPath: neck ? "polygon(0 0,100% 0,64% 100%,36% 100%)" : "polygon(36% 0,64% 0,100% 100%,0 100%)", offset: .45 },
    { opacity: 1, transform: "none", clipPath: "polygon(0 0,100% 0,100% 100%,0 100%)" },
  ], { duration: 340, easing: "cubic-bezier(.3,.7,.25,1)" });
}
