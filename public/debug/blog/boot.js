/**
 * What the blog adds to the engine: it wears the year of the computer it runs on, and in 2029 it tells
 * the desktop where its cards are, so that they are drawn as real glass. Opened by itself it is a dark page.
 */
import { state } from "../continuous-ui/js/main.js";
import { getSpectraRails, relZoomOf } from "../continuous-ui/js/layouts.js";
import { LOOK, SPACE } from "./data.js";
import { ENTRIES } from "./posts.js";

const root = document.documentElement;
/** Set by BlogApp.tsx on the iframe before this runs. */
const desk = window.frameElement?.desk ?? null;
root.toggleAttribute("data-alone", !desk);

/** Any CSS colour as "r, g, b", which is how the engine mixes its own. */
const dot = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
function rgb(colour) {
  dot.clearRect(0, 0, 1, 1); dot.fillStyle = "#888"; dot.fillStyle = colour; dot.fillRect(0, 0, 1, 1);
  return [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).join(", ");
}
function dress(look) {
  if (look) {
    root.dataset.era = look.era; root.classList.toggle("dark-mode", look.dark);
    for (const [name, value] of Object.entries(look.vars)) root.style.setProperty(name, value);
    let faces = document.getElementById("faces");
    if (!faces) { faces = document.createElement("style"); faces.id = "faces"; document.head.append(faces); }
    if (faces.textContent !== look.faces) faces.textContent = look.faces;
  }
  const own = (name) => getComputedStyle(root).getPropertyValue(name).trim();
  for (const [name, from] of [["accent", "--accent"], ["tension", "--accent"], ["inflow", "--inflow"], ["grid", "--fg"]]) root.style.setProperty(`--${name}-rgb`, rgb(own(from)));
  LOOK.font = own("--font");
  const paper = rgb(own("--rail"));
  LOOK.rail = (a) => (root.dataset.era === "spatial" ? "transparent" : `rgba(${paper}, ${a})`);
  document.querySelector("[data-theme-set]").click(); // The engine reads its colours again.
}

/* Keys that would change the page round the stage in the original, and every shortcut of the browser. */
/** The open post. A card that the engine has hidden keeps its class, but not its text. */
const full = () => document.querySelector(".is-fullscreen-panel[data-text] .c-full");
addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") return; // The app search of the desktop.
  const reading = full() && [" ", "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(event.key);
  if (event.metaKey || event.ctrlKey || event.altKey || "123hf".includes(event.key.toLowerCase()) || reading) event.stopImmediatePropagation();
}, true);

/** How far a list that is taller than the stage can move to each side. */
const spare = () => Math.max(0, (getSpectraRails(state.view.width, state.view.height, relZoomOf(state.cam), 0, 0, ENTRIES.length).totalH - state.view.height + 44) / 2);
/* The wheel zooms the map and moves a long list. On an open post it scrolls the text, and only a new push at the end moves away from it. */
let scrolled = 0;
document.getElementById("viewport").addEventListener("wheel", (event) => {
  const text = full();
  if (event.ctrlKey) return;
  if (!text) {
    if (state.layout !== "spectra" || relZoomOf(state.cam, true) > 1.05 || !spare()) return;
    state.cam.targetPanY = Math.max(-spare(), Math.min(spare(), state.cam.targetPanY - event.deltaY));
    event.stopImmediatePropagation(); event.preventDefault(); return;
  }
  const now = performance.now(), room = event.deltaY > 0 ? text.scrollHeight - text.clientHeight - text.scrollTop > 1 : text.scrollTop > 0;
  if (room || event.deltaY < 0 || now - scrolled < 260) { scrolled = now; event.stopImmediatePropagation(); if (!room) event.preventDefault(); else if (!text.contains(event.target)) text.scrollBy(0, event.deltaY); }
}, { passive: false, capture: true });

/** The part of the stage that no card covers, as a clip path: the glass is under the text, so a line would run through it. */
function between(boxes, w, h) {
  const rows = [...new Set([0, h, ...boxes.flatMap((b) => [b.y, b.y + b.h])])].filter((y) => y >= 0 && y <= h).sort((a, b) => a - b);
  let path = "";
  for (let i = 1; i < rows.length; i++) {
    const t = rows[i - 1], b = rows[i];
    let x = 0;
    for (const box of boxes.filter((o) => o.y < b && o.y + o.h > t).sort((p, q) => p.x - q.x)) { if (box.x > x) path += `M${x} ${t}H${box.x}V${b}H${x}Z`; x = Math.max(x, box.x + box.w); }
    if (x < w) path += `M${x} ${t}H${w}V${b}H${x}Z`;
  }
  return `path("${path || "M0 0"}")`;
}

const stage = document.getElementById("viewport"), lines = ["edges-svg", "bg-canvas", "domain-layer", "edge-labels-layer", "reticle-canvas"].map((id) => document.getElementById(id)), bar = document.getElementById("bar");
const cards = [...document.querySelectorAll(".sem-node")], pills = [...document.getElementById("edge-labels-layer").children];
/* Another computer has another screen, and moving to it can load this page again. The place of the reader survives both. */
const PLACE = "storm-blog-place";
const start = [innerWidth, innerHeight];
/** Of the stage, as the engine sees it: a font that arrives late makes the bar higher and the stage lower. */
const sizeNow = () => `${stage.clientWidth},${stage.clientHeight}`;
let size = sizeNow(), held, settling = 0, before = null, coming = { id: null, until: 0 };
function keepPlace(id) {
  if (id) coming.until = 0;
  else if (performance.now() < coming.until) {
    id = coming.id;
    // The engine's first look at the size of the stage can come after the click, and it shows the whole map again.
    if (held === undefined && relZoomOf(state.cam, true) < 2) press(id);
  }
  if (size !== sizeNow()) {
    size = sizeNow();
    // The engine shows the whole map after a change of size, and may have done so already: take the post of the last frame.
    held ??= id ?? before; clearTimeout(settling);
    settling = setTimeout(() => {
      const shape = Math.abs(Math.log(innerWidth / innerHeight / (start[0] / start[1])));
      save(held);
      // `held` stays until the page is gone: a frame may still come, and it would save an empty place.
      if (shape > .15) { location.reload(); return; }
      if (held) read(held);
      held = undefined;
    }, 350);
  }
  if (held === undefined) save(id);
  before = id;
}
let saved = "";
function save(id) {
  const next = JSON.stringify([state.layout, state.activeBasis, id]);
  if (next !== saved) try { sessionStorage.setItem(PLACE, saved = next); } catch { /* It works without. */ }
}
const press = (id) => document.querySelector(`[data-open="${CSS.escape(id)}"]`)?.click();
/** Opens a post again. That takes a moment, and the screen can change once more in it. */
function read(id) { coming = { id, until: performance.now() + 1500 }; press(id); }
function restore() {
  try {
    const [layout, basis, id] = JSON.parse(sessionStorage.getItem(PLACE)) ?? [];
    if (layout && layout !== state.layout) document.querySelector(`[data-layout="${layout}"]`)?.click();
    if (basis !== undefined && basis !== state.activeBasis) document.querySelector(`[data-basis="${basis}"]`)?.click();
    if (id) read(id);
  } catch { /* The map is a good start too. */ }
}

let drawn = "", liquid = false, reading = null, laid = 0;
function follow() {
  requestAnimationFrame(follow);
  // The card in the map is never higher than the stage. The text comes when a card has nearly all of it, however low that is.
  const [stageW, stageH] = [stage.clientWidth, stage.clientHeight];
  const zoom = relZoomOf(state.cam); // The engine makes the card up to 28 % larger on the way in.
  SPACE.card[1] = Math.min(268, (stageH - 16) / (1 + Math.min(0.28, Math.max(0, zoom - 1.05) * 0.16)));
  for (const el of cards) {
    const text = el._vis && el._w >= Math.min(700, stageW * .9) && el._h >= Math.min(420, stageH * .9) ? (stageW >= 700 ? "wide" : "narrow") : "";
    if ((el.dataset.text ?? "") !== text) { if (text) el.dataset.text = text; else delete el.dataset.text; }
  }
  if (state.layoutChangedMs !== laid) { laid = state.layoutChangedMs; if (state.layout === "spectra") state.cam.targetPanY = spare(); }
  const open = full();
  keepPlace(open?.closest(".sem-node").dataset.id ?? null);
  if (open !== reading) { reading = open; open?.focus({ preventScroll: true }); }
  if (!desk || root.dataset.era !== "spatial") { if (liquid) solid(); return; }
  const W = stageW, H = stageH, list = [];
  for (const el of cards) {
    if (!el._vis || !el._geo || +el._op < .03) continue;
    const [x, y, w, h] = el._geo.split(",").map(Number), l = Math.max(0, x), t = Math.max(0, y), r = Math.min(W, x + w), b = Math.min(H, y + h);
    if (r - l < 12 || b - t < 8) continue;
    list.push({ el, id: el.dataset.id, x: l, y: t, w: r - l, h: b - t, r: Math.min(h / 2, 22), z: +el._z, opacity: +el._op, linked: el._nbr || el._prim });
  }
  // Linked cards are one body of glass, and that lies on top.
  list.sort((a, b) => !!a.linked - !!b.linked || a.z - b.z);
  const box = bar.getBoundingClientRect();
  if (box.width) list.push({ el: bar, id: "bar", x: box.x, y: box.y, w: box.width, h: box.height, r: box.height / 2, z: 200, opacity: 1 });
  const key = list.map((c) => `${c.id}${c.x},${c.y},${c.w},${c.h},${c.opacity},${c.linked}`).join();
  const now = desk.glass(list.map(({ id, x, y, w, h, r, opacity, linked }) => ({ id, x, y, w, h, r, opacity, linked })), key !== drawn);
  if (now === liquid && key === drawn) return;
  drawn = key;
  if (!now) { solid(); return; }
  if (!liquid) { liquid = true; root.toggleAttribute("data-liquid", true); }
  const clip = between(list.filter((c) => c.el !== bar), W, H);
  for (const layer of lines) layer.style.clipPath = clip;
  // Half a sentence between two cards says nothing.
  for (const pill of pills) {
    if (pill.style.display === "none") continue;
    const w = pill.offsetWidth, h = pill.offsetHeight, x = parseFloat(pill.style.left) - w / 2, y = parseFloat(pill.style.top) - h / 2;
    pill.style.visibility = list.some((c) => c.x < x + w && c.x + c.w > x && c.y < y + h && c.y + c.h > y) ? "hidden" : "";
  }
  // A name under another card fades as its own glass is taken away.
  list.forEach((c, i) => {
    let hidden = 0;
    for (const o of list.slice(i + 1)) hidden = Math.max(hidden, Math.max(0, Math.min(c.x + c.w, o.x + o.w) - Math.max(c.x, o.x)) * Math.max(0, Math.min(c.y + c.h, o.y + o.h) - Math.max(c.y, o.y)) / (c.w * c.h));
    const seen = Math.max(0, 1 - hidden * 5).toFixed(2);
    if (c.el._seen !== seen) c.el.style.setProperty("--seen", c.el._seen = seen);
  });
}
function solid() {
  liquid = false; drawn = ""; for (const pill of pills) pill.style.visibility = "";
  root.toggleAttribute("data-liquid", false);
  for (const layer of lines) layer.style.clipPath = "";
  for (const el of cards) { el._seen = undefined; el.style.removeProperty("--seen"); }
}

// The engine has started by now, so its frame always comes before ours. It starts without sound.
document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "m", bubbles: true }));
dress(desk?.look()); desk?.changed(dress);
requestAnimationFrame(() => requestAnimationFrame(() => { restore(); follow(); }));
