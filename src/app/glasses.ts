"use client";

import { useMemo, useSyncExternalStore } from "react";
import { ERA_EVENT } from "./eras";
import { CAMERA_FOV, SCREEN_Z } from "./deskView";

/**
 * Whether the visitor is wearing the generation IV glasses. The 3D scene (SpatialScene) flies them
 * on and off and moves the windows; GlassesView draws what is seen through the lenses. Both follow
 * this one switch, so every way out (button, Esc, another computer, the flat desktop) is the same.
 */
let worn = false;
/** The visitor took them off by hand: leave them on the stand until the generation changes. */
let declined = false;
const listeners = new Set<() => void>();

export function setWorn(next: boolean) {
  if (worn === next) return;
  worn = next;
  listeners.forEach(listener => listener());
}

/** Arriving in 2029 puts them on without asking, unless they were taken off on purpose. */
export function arriveWorn() { if (!declined) setWorn(true); }

/** The visitor's own hand: once taken off they stay off until it puts them on again. */
export function toggleWorn() { declined = worn; setWorn(!worn); }

export const isWorn = () => worn;

function subscribe(listener: () => void) {
  // A generation change always takes them off: the next computer has its own screen.
  if (!listeners.size) window.addEventListener(ERA_EVENT, takeOff);
  listeners.add(listener);
  return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener(ERA_EVENT, takeOff); };
}
function takeOff() { declined = false; setWorn(false); }

export function useWorn() {
  return useSyncExternalStore(subscribe, isWorn, () => false);
}

/** Nodes of the overlay that the scene moves during a flight or an orbit, without a React render. */
export const glassesOverlay: { root: HTMLElement | null; chip: HTMLElement | null; agents: HTMLElement | null; /** Asks the scene to place them again. */ place: () => void; /** Set by the glass (glassDesk.ts) while it wants the picture of the desk, to be read in the frame that drew it. */ painted: ((desk: HTMLCanvasElement) => void) | null; /** Set by the glass too: a pane of the overlay came or went. */ changed: (() => void) | null } = { root: null, chip: null, agents: null, place: () => {}, painted: null, changed: null };

/** The panel in world units (build_hardware.py: spatial). 1 unit is 25 cm, so it is a 60 cm window. */
export const PANEL = { width: 2.4, height: 1.284 };
const RATIO = PANEL.width / PANEL.height, TAN = 2 * Math.tan(CAMERA_FOV * Math.PI / 360);
/** Worn, this much stays free above the panel for the page's bar and below it for the button. */
const MARGIN = 128;
/** Widest panel, as a share of the page's height, that leaves the sword and the cup in sight on either side. */
const BESIDE = 1.1;
/** Below this the desktop's bar and two windows no longer fit, so a small page shows it scaled down. */
const MIN_CSS_WIDTH = 800;
/** The agents' pane, and with its gap to the panel and the frame what it takes from either side. */
const AGENTS_WIDTH = 256, AGENTS_GAP = 16, SIDE = AGENTS_WIDTH + AGENTS_GAP + 28;

/** Size of the worn panel on the page, in CSS pixels. */
export function wornSize(width: number, height: number) {
  const upright = width / Math.max(1, height) < 1;
  // Even, so that centred things inside it land on whole pixels too.
  const w = 2 * Math.round((upright ? width * .92 : Math.max(width * .4, Math.min(height * BESIDE, width - 2 * SIDE, (height - 2 * (height < 760 ? 108 : MARGIN)) * RATIO))) / 2);
  return { width: w, height: Math.round(w / RATIO) };
}
/** Where the agents hang on the page: left of the panel, or above it on an upright phone. Null when there is no room. */
export function agentsBox(width: number, height: number) {
  const panel = wornSize(width, height), left = (width - panel.width) / 2, top = (height - panel.height) / 2;
  if (width < height) return width < 700 && top > 304 ? { x: left, y: top - 172, width: panel.width, height: 160 } : null;
  return left < SIDE ? null : { x: Math.round(left) - AGENTS_GAP - AGENTS_WIDTH, y: Math.round(top), width: AGENTS_WIDTH, height: height < 820 ? 246 : 284 };
}
/**
 * The desktop is laid out at exactly the size it has through the glasses, so its text lands one to
 * one on the display's pixels. Anything else would be scaled, and scaled text is soft text.
 */
export function panelPixels(width: number, height: number) {
  const size = wornSize(width, height), cssWidth = Math.max(MIN_CSS_WIDTH, size.width);
  return { cssWidth, cssHeight: cssWidth === size.width ? size.height : Math.round(cssWidth / RATIO) };
}
const watchSize = (listener: () => void) => { window.addEventListener("resize", listener); return () => window.removeEventListener("resize", listener); };
/** The same object until the page changes size. */
export function usePanelPixels() {
  const key = useSyncExternalStore(watchSize, () => { const { cssWidth, cssHeight } = panelPixels(window.innerWidth, window.innerHeight); return `${cssWidth}x${cssHeight}`; }, () => "1122x600");
  return useMemo(() => { const [cssWidth, cssHeight] = key.split("x").map(Number); return { cssWidth, cssHeight }; }, [key]);
}

/** How far the visitor sits from the middle of the desk. */
const SEAT = 8.6;
/** How far the panel as it was built would have to be from the eye to have that size on the page. */
const built = (width: number, height: number) => PANEL.width * height / (wornSize(width, height).width * TAN);
/** The panel hangs where the monitors of the other years stand, so it grows to keep its size on the page from there. */
export const wornDistance = (width: number, height: number) => Math.max(SEAT - SCREEN_Z, built(width, height));
export const wornScale = (width: number, height: number) => wornDistance(width, height) / built(width, height);
/** How large the panel is at this moment, 1 as it was built. The scene writes it while the glasses go on or come off. */
export const panelScale = { value: 1 };
/** From the panel to the eye, square on, in the same form as deskView's frontCamera. */
export function wornCamera(width: number, height: number) {
  return { target: [0, 0, 0] as [number, number, number], position: [0, 0, wornDistance(width, height)] as [number, number, number] };
}
/** Where the panel moves when the glasses go on: up, so that it hangs clear of the desk, and no nearer. */
export function wornOffset(width: number, height: number): [number, number, number] {
  // On an upright phone the eye is further away: higher too, so that the desk still runs off the foot of the page.
  return [0, Math.max(.14, (SCREEN_Z + wornDistance(width, height) - 3.15) * TAN / 2 - 1.4), 0];
}

/**
 * A transform for a panel that faces the camera at its own size: a move by whole pixels, which the
 * browser paints without resampling. Null for any other view, which needs the projective matrix.
 */
export function flatPin(width: number, height: number, quad: readonly (readonly [number, number])[]) {
  const [x, y] = quad[0], corners = [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];
  return quad.every(([a, b], i) => Math.abs(a - corners[i][0]) < .75 && Math.abs(b - corners[i][1]) < .75) ? `translate(${Math.round(x)}px,${Math.round(y)}px)` : null;
}

/** Long enough to see what is on the stand before it leaves. */
export const ARRIVE_AFTER_MS = 900;
export const WEAR_MS = 1750;
export const REMOVE_MS = 1350;

const ease = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/**
 * One timeline for the whole move, 0 (on the stand) to 1 (worn). First the glasses leave the stand
 * and reach the eye, then the lens edges close in and the windows come forward.
 */
export function wearPose(progress: number) {
  return { flight: ease(progress, 0, .62), lens: ease(progress, .48, .7), windows: ease(progress, .42, 1), camera: ease(progress, .3, 1) };
}
