/** The posts as a graph. It takes the place of ../continuous-ui/js/data.js, through the import map in index.html. */
import { ENTRIES, GROUPS } from "./posts.js";

/** The world is the stage as it is now, so one unit is one pixel: a low, wide screen gets a low, wide map, a phone a tall one. */
const BAR = 56, MARGIN = 36;
export const WORLD_W = Math.max(300, innerWidth - MARGIN), WORLD_H = Math.max(180, innerHeight - BAR - MARGIN);
const tall = WORLD_H > WORLD_W, low = WORLD_H < 330, TAG = low || WORLD_W < 420 ? [128, 26] : [146, 30];
const across = (x, y) => (tall ? [y / 540, x / 860] : [x / 860, y / 540]);
/** Puts the names where posts.js wants them, then moves apart the ones that lie on each other. */
function settle(entries) {
  const [w, h] = [TAG[0] + 10, TAG[1] + 8], spots = entries.map(({ at }) => { const [x, y] = across(...at); return { x: x * WORLD_W, y: y * WORLD_H }; });
  const keep = (value, size, world) => Math.min(world - size / 2, Math.max(size / 2, value));
  for (let round = 0; round < 400; round++) {
    let moved = false;
    for (let i = 0; i < spots.length; i++) for (let j = 0; j < i; j++) {
      const a = spots[i], b = spots[j], dx = a.x - b.x, dy = a.y - b.y, ox = w - Math.abs(dx), oy = h - Math.abs(dy);
      if (ox <= 0.5 || oy <= 0.5) continue;
      moved = true;
      // Sideways only when that is clearly shorter: names are wide and low. Late rounds mix both, to leave a full corner.
      if (ox < oy * (round % 7 === 6 ? 9 : 1.5)) { const push = (dx < 0 ? -ox : ox) * 0.3; a.x += push; b.x -= push; }
      else { const push = (dy < 0 ? -oy : oy) * 0.3; a.y += push; b.y -= push; }
    }
    for (const spot of spots) { spot.x = keep(spot.x, TAG[0], WORLD_W); spot.y = keep(spot.y, TAG[1], WORLD_H); }
    if (!moved) break;
  }
  return spots.map(({ x, y }) => [Math.round(x), Math.round(y)]);
}

export const LAYOUTS = ["constellation", "sunburst", "grid", "spectra"];
export const LAYOUT_NAMES = { constellation: "Map", sunburst: "Orbit", grid: "Grid", spectra: "List" };
export const TOUR_PATH = ["zoom", "glass", "refraction", "curved", "rust", "sand", "checks", "parallel", "notes"];
export const HOME_ID = "zoom";
const cols = Math.max(2, Math.floor(WORLD_W / (TAG[0] + 14))), lines = Math.ceil(ENTRIES.length / cols);
const colW = Math.min(190, WORLD_W / cols), rowH = Math.min(100, WORLD_H / lines), ring = (k) => [WORLD_W * k - TAG[0] * 0.3, WORLD_H * k - 12];
export const SPACE = {
  rings: [ring(0.27), ring(0.41), ring(0.5)], spokes: ring(0.5), hint: [24, 0],
  cols, colW, rowH, startX: (WORLD_W - colW * (cols - 1)) / 2, startY: (WORLD_H - rowH * (lines - 1)) / 2, guide: [0, WORLD_H],
  tag: TAG, card: [304, 268], sticky: true, scrolls: true,
};
/** boot.js sets the font and the rail when the year changes. */
export const LOOK = {
  font: "system-ui, sans-serif",
  rail: () => "transparent",
  rings: ["1 link away", "2 links away", "Further"],
  dropHub: "Drop to put it in the middle",
  hub: () => "",
  rank: (basis) => (basis ? basis.name : "Most linked"),
  budget: () => "Links",
};
export const BASIS = [
  { sym: "New", code: "", name: "Newest" }, { sym: "AI", code: "", name: "Agents" }, { sym: "UI", code: "", name: "Interfaces" },
  { sym: "3D", code: "", name: "Graphics" }, { sym: "Web", code: "", name: "Web" },
];

const LINK = /\[\[([a-z0-9]+)(?:\|([^\]]+))?\]\]/g;
const titles = new Map(ENTRIES.map((entry) => [entry.id, entry]));
/** Splits a paragraph into plain text and links. A link without words of its own takes the short name in lower case. */
export function parts(text) {
  const out = [];
  let from = 0;
  for (const match of text.matchAll(LINK)) {
    if (match.index > from) out.push(text.slice(from, match.index));
    const target = titles.get(match[1]);
    out.push({ id: match[1], text: match[2] ?? target?.short.toLowerCase() ?? match[1] });
    from = match.index + match[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
const plain = (text) => parts(text).map((part) => (typeof part === "string" ? part : part.text)).join("");
const day = new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });

export function createGraphData() {
  const dated = ENTRIES.filter((entry) => entry.date).sort((a, b) => (a.date < b.date ? -1 : 1));
  const spots = settle(ENTRIES), nodes = ENTRIES.map((entry, i) => {
    const [x, y] = spots[i], words = entry.body.map(plain).join(" ").split(/\s+/).length;
    return {
      ...entry, deck: entry.group, tension: false, claim: entry.line, x, y,
      v: [entry.date ? 0.3 + 0.7 * ((dated.indexOf(entry) + 1) / dated.length) : 0.04, ...entry.topics],
      when: entry.date ? day.format(new Date(entry.date)) : "", minutes: Math.max(1, Math.round(words / 200)),
      homeX: x, homeY: y, customX: x, customY: y,
      att: 0, detail: 0, surge: 0, sx: 0, sy: 0, curW: SPACE.tag[0], curH: SPACE.tag[1], inited: false,
    };
  });
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  /** One line for each pair, with the sentence that makes the link. */
  const edges = [];
  for (const { id, body } of ENTRIES) {
    const seen = new Set();
    for (const sentence of body.flatMap((text) => text.match(/[^.?!]+(?:[.?!](?!\s)[^.?!]*)*[.?!]*\s*/g) ?? []))
      for (const [, to] of sentence.matchAll(LINK)) if (to !== id && !seen.has(to)) { seen.add(to); edges.push([id, to, "mentions", 0.8, plain(sentence).trim()]); }
  }
  const count = () => new Map(nodes.map((node) => [node.id, 0]));
  const inDeg = count(), outDeg = count(), neighbors = new Map(nodes.map((node) => [node.id, new Set()])), adjList = new Map(nodes.map((node) => [node.id, []]));
  for (const [a, b] of edges) {
    outDeg.set(a, outDeg.get(a) + 1); inDeg.set(b, inDeg.get(b) + 1);
    neighbors.get(a).add(b); neighbors.get(b).add(a); adjList.get(a).push(b); adjList.get(b).push(a);
  }
  const degree = (node) => inDeg.get(node.id) + outDeg.get(node.id), most = Math.max(1, ...nodes.map(degree));
  for (const node of nodes) { node.sigma = 0.1 + 0.89 * (degree(node) / most); node.domIdx = 0; node.basisEq = node.when; }
  const domains = low || tall ? [] : GROUPS.map((group, deck) => { const [x, y] = across(...group.at); return { id: group.id, deck, label: group.label, short: group.label, x: x * WORLD_W, y: y * WORLD_H }; });
  return { nodes, edges, domains, nodeMap, inDeg, outDeg, neighbors, adjList, edgeCosines: edges.map(() => 0) };
}
