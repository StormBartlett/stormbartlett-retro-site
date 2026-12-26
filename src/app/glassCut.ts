export type Box = { x: number; y: number; w: number; h: number };

/** Room round a sheet that its own outline and focus ring may use. */
const EDGE = 60;

/**
 * The text of a lower window must not show through the glass that lies on it, because the glass is drawn
 * behind all text. This is the part of `box` that no cover hides, as a clip path in the box's own pixels:
 * strips between the covers' edges. Null when nothing covers it.
 */
export function uncovered(box: Box, covers: readonly Box[]): string | null {
  const holes = covers.map(c => ({ l: c.x - box.x, t: c.y - box.y, r: c.x + c.w - box.x, b: c.y + c.h - box.y })).filter(c => c.r > 0 && c.b > 0 && c.l < box.w && c.t < box.h);
  if (!holes.length) return null;
  const left = -EDGE, right = box.w + EDGE, top = -EDGE, bottom = box.h + EDGE;
  const rows = [...new Set([top, bottom, ...holes.flatMap(c => [c.t, c.b])])].filter(y => y >= top && y <= bottom).sort((a, b) => a - b);
  let path = "";
  for (let i = 1; i < rows.length; i++) {
    const t = rows[i - 1], b = rows[i];
    let x = left;
    for (const hole of holes.filter(c => c.t < b && c.b > t).sort((p, q) => p.l - q.l)) { if (hole.l > x) path += `M${x} ${t}H${hole.l}V${b}H${x}Z`; x = Math.max(x, hole.r); }
    if (x < right) path += `M${x} ${t}H${right}V${b}H${x}Z`;
  }
  return `path("${path || "M0 0"}")`;
}
