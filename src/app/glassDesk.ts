import { createGlass, type Glass, type GlassView, type Pane, type Source } from "../../vendor/meniscus";
import { uncovered, type Box } from "./glassCut";
import { glassGuests, type Guest } from "./glassGuests";
import { glassesOverlay } from "./glasses";

/**
 * Everything the site knows about its glass. The panes are ordinary elements of the desktop; this reads
 * where they are and has meniscus draw them on one canvas behind all text. It draws only when something
 * moved, or as often as the rain behind the glass falls.
 */
const RAIN_MS = 1000 / 20;
/** Panes that flow into each other: the bar with its menus and the voice drop, and the icons among themselves. */
export const BAR = 1;
const ICONS = 2;

type Look = Pick<Pane, "depth" | "frost" | "tint" | "ink">;
type Kind = { select: string; look: "panel" | "sheet" | "bar" | "stone" | /** Only text on the wall: no glass, but glass may lie on it. */ "text"; group?: number; /** Its text waits until the glass has arrived. */ pours?: boolean };
/** On a light wall the shadow that a dark room needs would look like dirt. */
const ON_WALL = { shadow: .35 };
/** From the bottom of the pile to the top. */
const KINDS: Kind[] = [
  { select: ".desktop-signature", look: "text" }, { select: ".desktop-icon .art", look: "stone", group: ICONS },
  { select: ".window[data-app]:not([data-min])", look: "sheet", pours: true },
  { select: ".menubar", look: "bar", group: BAR }, { select: ".voice-mic", look: "bar", group: BAR },
  { select: ".menu.is-open .menu-dropdown", look: "bar", group: BAR, pours: true }, { select: ".voice-pane", look: "bar", group: BAR, pours: true },
  { select: ".context-menu", look: "bar", pours: true }, { select: ".file-operation-notice", look: "bar", pours: true }, { select: ".era-welcome", look: "sheet", pours: true },
  { select: ".app-launcher", look: "sheet", pours: true },
];
const NIGHT: Record<Exclude<Kind["look"], "text">, Look> = {
  panel: { depth: 26, frost: .02, tint: [.05, .06, .08, .2], ink: "none" },
  sheet: { depth: 18, frost: .55, tint: [.09, .1, .13, .5], ink: "light" },
  bar: { depth: 16, frost: .4, tint: [.12, .13, .17, .4], ink: "light" },
  stone: { depth: 15, frost: .1, tint: [1, 1, 1, .07], ink: "none" },
};
const DAY: Record<Exclude<Kind["look"], "text">, Look> = {
  ...NIGHT,
  sheet: { depth: 9, frost: .6, tint: [.95, .96, .975, .84], ink: "dark" },
  bar: { depth: 8, frost: .5, tint: [.95, .96, .975, .8], ink: "dark" },
};

/** Cards inside an app. A small one is clear, a large one is as calm as a window, because it is for reading. */
const CARDS = 3;
function card({ h, opacity, linked }: Guest, dark: boolean): Partial<Pane> {
  const large = Math.min(1, Math.max(0, (h - 40) / 260)), white = dark ? .1 : .5 + .4 * large;
  return { depth: 9 + 9 * large, frost: .12 + .5 * large, tint: dark ? [.5 - .4 * large, .52 - .41 * large, .58 - .44 * large, .12 + .46 * large] : [.98, .98, .99, white], ink: dark ? "light" : "dark", shadow: .5 + .3 * large, opacity, group: linked ? CARDS : undefined };
}

type Piece = { el: HTMLElement; id: string; kind: Kind; box: Box; r: number; frame?: { box: Box; el: HTMLElement } };
const STYLE: MutationObserverInit = { attributes: true, attributeFilter: ["style"] };
let serial = 0;
const ids = new WeakMap<Element, string>();
const idOf = (el: Element) => { let id = ids.get(el); if (!id) ids.set(el, id = `g${++serial}`); return id; };

/** Where an element lies in the desktop, before the panel's own transform. Text stays on whole pixels, and so do these. */
function boxIn(root: HTMLElement, el: HTMLElement): Box {
  let x = 0, y = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) { x += node.offsetLeft; y += node.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** The light over the rain (`.backdrop::after`), painted once: the glass has to show the same room as the page beside it. */
function wash(width: number, height: number) {
  const canvas = document.createElement("canvas"), w = canvas.width = Math.ceil(width / 4), h = canvas.height = Math.ceil(height / 4), ctx = canvas.getContext("2d")!;
  const glow = (cx: number, cy: number, rx: number, ry: number, stops: [number, string][]) => {
    ctx.save(); ctx.translate(cx * w, cy * h); ctx.scale(rx * w, ry * h);
    const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); stops.forEach(([at, colour]) => fill.addColorStop(at, colour));
    ctx.fillStyle = fill; ctx.fillRect(-9, -9, 18, 18); ctx.restore();
  };
  // CSS paints its first layer on top. "ellipse at 50% 60%" reaches the farthest corner, which is √2 times the farther sides.
  glow(.5, .6, .5 * Math.SQRT2, .6 * Math.SQRT2, [[.4, "#05060800"], [1, "#050608d9"]]);
  glow(.82, .5, .44, .52, [[0, "#c22dff24"], [1, "#c22dff00"]]);
  glow(.24, .62, .46, .46, [[0, "#1fe4ff1f"], [1, "#1fe4ff00"]]);
  // Only in the glass: two soft windows of light, as a photographer hangs them. A dark room alone leaves nothing to bend.
  ctx.translate(w / 2, h / 2); ctx.rotate(-.42);
  for (const [at, wide, alpha] of [[-.27, .15, .13], [.24, .09, .1]]) {
    const band = ctx.createLinearGradient((at - wide) * w, 0, (at + wide) * w, 0);
    for (const [stop, share] of [[0, 0], [.3, .8], [.5, 1], [.7, .8], [1, 0]]) band.addColorStop(stop, `rgba(214,226,255,${alpha * share})`);
    ctx.fillStyle = band; ctx.fillRect((at - wide) * w, -w, 2 * wide * w, 2 * w);
  }
  return canvas;
}
/** The flat desktop's wallpaper as a picture. A pattern from Settings gives its plain colour. */
async function wall(root: HTMLElement) {
  const style = getComputedStyle(root), url = style.backgroundImage.match(/url\("(.*)"\)/)?.[1], width = root.offsetWidth, height = root.offsetHeight;
  const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d")!; ctx.fillStyle = style.backgroundColor; ctx.fillRect(0, 0, width, height);
  if (url) { const image = new Image(1600, 1000); image.src = url; await image.decode(); const k = Math.max(width / 1600, height / 1000); ctx.drawImage(image, (width - 1600 * k) / 2, (height - 1000 * k) / 2, 1600 * k, 1000 * k); }
  return canvas;
}

export type GlassDesk = { voice(level: number): void; destroy(): void };

/** Null where the glass cannot be drawn; every pane then stays the solid sheet that spatial.css gives it. */
export function installGlass(root: HTMLElement, model: boolean): GlassDesk | null {
  // In 3D the canvas lies under the panel and as wide as the page, so the glass may cast light and shadow round itself.
  const pin = model ? root.closest<HTMLElement>(".model-screen-html")?.parentElement ?? null : null, home = model ? pin?.parentElement : root;
  if (!home) return null;
  const canvas = document.createElement("canvas");
  canvas.className = "glass-canvas"; canvas.setAttribute("aria-hidden", "true");
  let glass: Glass | null;
  try { glass = createGlass(canvas, { base: [5 / 255, 6 / 255, 8 / 255], still: false, onContext: state => { root.toggleAttribute("data-liquid", state === "restored"); if (state === "restored") changed(); } }); } catch { return null; }
  if (!glass) return null;
  const surface = glass;
  home.prepend(canvas);
  let desk: HTMLCanvasElement | null = null, over = false, pieces: Piece[] = [], drawn = -1, frame = 0, rain: ReturnType<typeof setTimeout> | undefined, rainfall: HTMLCanvasElement | null = null, stale = true;
  const touched = new Set<HTMLElement>();
  /* The page's bar, the agents and the button lie over the 3D desk, so their glass is on a second sheet there. */
  let front: { view: GlassView; canvas: HTMLCanvasElement; root: HTMLElement } | null = null;

  function sources() {
    const width = canvas.clientWidth, height = canvas.clientHeight, rainy = document.querySelector<HTMLCanvasElement>(".backdrop canvas");
    if (model && rainy) {
      const list: Source[] = [{ canvas: rainy, x: 0, y: 0, w: rainy.clientWidth, h: rainy.clientHeight, opacity: +getComputedStyle(rainy).opacity }, { canvas: wash(width, height), x: 0, y: 0, w: width, h: height }];
      if (desk) list.push({ canvas: desk, x: 0, y: 0, w: width, h: height });
      rainfall = rainy; surface.sources(list); changed();
    } else void wall(root).then(picture => { if (!over) { surface.sources([{ canvas: picture, x: 0, y: 0, w: width, h: height }]); changed(); } }, () => {});
  }

  function collect(): Piece[] {
    const list: Piece[] = [];
    for (const kind of KINDS) {
      const found = Array.from(root.querySelectorAll<HTMLElement>(kind.select)).filter(el => el.offsetWidth && !el.closest("[data-ghost]"));
      if (kind.look === "sheet" && found.length > 1) found.sort((a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0));
      for (const el of found) { const box = boxIn(root, el), r = el.classList.contains("art") ? box.w * .32 : parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0; const inside = kind.look === "sheet" && glassGuests.list.size ? el.querySelector("iframe") : null; list.push({ el, id: idOf(el), kind, box, r: Math.min(r, box.w / 2, box.h / 2), ...(inside && glassGuests.list.has(inside) && { frame: { el: inside, box: boxIn(root, inside) } }) }); }
    }
    return list;
  }

  /** How an element lies on the page: moved by whole pixels, or turned with the view. */
  function place(node: HTMLElement | null): { x: number; y: number; matrix?: DOMMatrix } {
    const transform = node?.style.transform ?? "", flat = transform.match(/^translate\((-?[\d.]+)px, ?(-?[\d.]+)px\)$/);
    return flat ? { x: +flat[1], y: +flat[2] } : transform ? { x: 0, y: 0, matrix: new DOMMatrix(transform) } : { x: 0, y: 0 };
  }

  function draw() {
    if (over || !root.isConnected) return;
    drawn = Number(document.timeline.currentTime);
    cancelAnimationFrame(frame); frame = 0;
    if (stale) { pieces = collect(); stale = false; }
    const looks = document.documentElement.classList.contains("dark-mode") ? NIGHT : DAY, { x, y, matrix } = place(pin), hidden = pin?.style.visibility === "hidden";
    const at = (box: Box, r: number, look: Look, rest: Partial<Pane>): Pane => ({ x: box.x + x, y: box.y + y, w: box.w, h: box.h, r, ...look, ...(!model && looks === DAY && ON_WALL), ...rest, ...(matrix && { matrix }) });
    const panel: Pane[] = model ? [at({ x: 0, y: 0, w: root.offsetWidth, h: root.offsetHeight }, parseFloat(getComputedStyle(root.closest(".model-screen-html")!).borderTopLeftRadius) || 0, looks.panel, { id: "panel" })] : [];
    surface.panes(hidden ? [] : [...panel, ...pieces.flatMap(({ kind, box, r, id, frame }) => kind.look === "text" ? [] : [at(box, r, looks[kind.look], { id, group: kind.group }),
      ...(frame ? glassGuests.list.get(frame.el) ?? [] : []).map(guest => at({ x: guest.x + frame!.box.x, y: guest.y + frame!.box.y, w: guest.w, h: guest.h }, guest.r, looks.sheet, { id: `${id}-${guest.id}`, ...card(guest, looks === NIGHT) }))])]);
    if (model) overlay();
    const busy = surface.render();
    text();
    // What this wrote itself is no news.
    watch.takeRecords(); turned.takeRecords();
    if (busy) frame = requestAnimationFrame(draw);
  }

  function overlay() {
    const root = glassesOverlay.root;
    if (front && front.root !== root) { front.view.destroy(); front.canvas.remove(); front.root.removeAttribute("data-liquid"); turned.disconnect(); turned.observe(pin!, STYLE); front = null; }
    if (!root) return;
    if (!front) {
      const sheet = canvas.cloneNode() as HTMLCanvasElement;
      root.prepend(sheet); root.toggleAttribute("data-liquid", true); turned.observe(root, { ...STYLE, subtree: true });
      front = { view: surface.view(sheet), canvas: sheet, root };
    }
    const list = Array.from(root.querySelectorAll<HTMLElement>("[data-pane]")).filter(el => el.style.visibility !== "hidden").map((el): Pane => {
      const { x, y, matrix } = place(el), w = el.offsetWidth, h = el.offsetHeight;
      return { x, y, w, h, r: Math.min(h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius)), ...NIGHT.bar, id: idOf(el), opacity: +getComputedStyle(el).opacity, ...(matrix && { matrix }) };
    });
    const bar = document.querySelector<HTMLElement>(".hud-id:not([data-ghost]) nav"), page = document.documentElement;
    if (bar?.offsetWidth && (page.hasAttribute("data-worn") || !page.hasAttribute("data-screen-close"))) { const { x, y, width: w, height: h } = bar.getBoundingClientRect(); list.push({ x, y, w, h, r: h / 2, ...NIGHT.bar, id: "bar" }); bar.toggleAttribute("data-liquid", true); }
    front.view.panes(list);
  }

  /** The text: it comes in once its glass is there, and what lies under other glass is cut away. */
  function text() {
    for (const { el, id, kind, box } of pieces) {
      const grown = kind.pours ? surface.shape(id)?.grown ?? 1 : 1, opacity = grown >= .98 ? "" : Math.max(0, (grown - .5) / .48).toFixed(2);
      if (el.style.opacity !== opacity) el.style.opacity = opacity;
      const icon = kind.look === "stone", target = icon ? el.closest<HTMLElement>(".desktop-icon")! : el;
      if (kind.look === "bar") continue;
      const above = pieces.slice(pieces.findIndex(piece => piece.el === el) + 1).filter(piece => piece.kind.look !== "stone" && piece.kind.look !== "text").map(piece => piece.box);
      // Half a name beside a menu says nothing, so a covered name goes as a whole.
      const name = icon ? target.querySelector<HTMLElement>(".icon-label") : null;
      if (name) { const n = boxIn(root, name), seen = above.some(c => c.x < n.x + n.w && c.x + c.w > n.x && c.y < n.y + n.h && c.y + c.h > n.y) ? "hidden" : ""; if (name.style.visibility !== seen) { name.style.visibility = seen; touched.add(name); } }
      const clip = uncovered(icon ? boxIn(root, target) : box, above) ?? "";
      if (target.style.clipPath !== clip) { target.style.clipPath = clip; touched.add(target); }
    }
  }

  /** Something is in another place. In the frame that moved it, if this frame has not drawn yet. */
  function changed() { stale = true; follow(); }
  function follow() { if (Number(document.timeline.currentTime) !== drawn) draw(); else if (!frame) frame = requestAnimationFrame(draw); }
  const beat = () => { rain = setTimeout(() => { if (rainfall && !document.hidden) { surface.capture(rainfall); if (!frame) frame = requestAnimationFrame(draw); } beat(); }, RAIN_MS); };

  const watch = new MutationObserver(records => { if (records.some(record => record.target !== canvas)) changed(); });
  watch.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class", "data-min", "data-front", "hidden"] });
  // The scene turns the panel in its own frame, after this has drawn: draw again, or the glass trails behind.
  const turned = new MutationObserver(draw);
  if (pin) turned.observe(pin, STYLE);
  if (model) {
    glassesOverlay.changed = follow;
    glassesOverlay.painted = picture => { if (desk !== picture) { desk = picture; sources(); } surface.capture(picture); if (!frame) frame = requestAnimationFrame(draw); };
    glassesOverlay.place();
  }
  const themed = new MutationObserver(() => { if (!model) sources(); changed(); });
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-desktop-wallpaper"] });
  let size = "";
  const resized = new ResizeObserver(() => { const now = `${canvas.clientWidth}x${canvas.clientHeight}`; if (now !== size) { size = now; sources(); } changed(); });
  resized.observe(canvas); resized.observe(root);
  const pointer = (event: PointerEvent) => {
    const from = model ? { left: 0, top: 0 } : canvas.getBoundingClientRect(), x = event.clientX - from.left, y = event.clientY - from.top;
    surface.light(x, y);
    if (event.type === "pointerdown") surface.touch(x, y, .3);
    follow();
  };
  window.addEventListener("pointermove", pointer, { passive: true }); window.addEventListener("pointerdown", pointer, { passive: true });
  root.toggleAttribute("data-liquid", true);
  glassGuests.draw = () => { if (glassGuests.list.size && !pieces.some(piece => piece.frame)) stale = true; draw(); };
  beat();
  return {
    voice(level) { surface.voice(level, BAR); if (!frame) frame = requestAnimationFrame(draw); },
    destroy() {
      over = true; glassGuests.draw = null; cancelAnimationFrame(frame); clearTimeout(rain); watch.disconnect(); turned.disconnect(); themed.disconnect(); resized.disconnect();
      window.removeEventListener("pointermove", pointer); window.removeEventListener("pointerdown", pointer);
      if (model) { glassesOverlay.painted = null; glassesOverlay.changed = null; }
      front?.canvas.remove(); front?.root.removeAttribute("data-liquid"); document.querySelector(".hud-id nav")?.removeAttribute("data-liquid");
      root.removeAttribute("data-liquid"); touched.forEach(el => { el.style.clipPath = el.style.visibility = ""; }); pieces.forEach(({ el }) => { el.style.opacity = ""; });
      surface.destroy(); canvas.remove();
    },
  };
}
