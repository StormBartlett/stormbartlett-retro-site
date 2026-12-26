import { hang, railPoint, reach, tagPlace, type Point, type Room } from "./air";

/**
 * The agent of 2029 is a length of cord. It is tied to something real on the desk, draws the line under
 * the question, ties itself into a figure, and carries the apps across the room. This file is its shape.
 */
export type Figure = "knot" | "person" | "layers" | "play" | "note" | "tick" | "question" | "cup" | "bolt" | "moon" | "sun" | "sheet";
/** Points the figure is drawn with, whatever it shows, so any figure can turn into any other. */
export const FIGURE_POINTS = 320;
type Flat = readonly (readonly [number, number])[];

/**
 * A Turk's head, the sailor's knot: under and over itself, with four loops, one for each worker. It goes
 * round nearly twice, the second time beside the first, and so leaves on the far side.
 */
const KNOT: Point[] = Array.from({ length: 211 }, (_, i) => {
  const t = i / 210 * Math.PI * 10.5, a = 1.75 - t, again = Math.min(1, Math.max(0, (t / Math.PI - 5.4) / 1.2)), r = .66 + .36 * Math.cos(t * 4 / 3) - .115 * again;
  return [r * Math.cos(a), r * Math.sin(a), .34 * Math.sin(t * 4 / 3)];
});
/** One line each, from the lower left to the upper right, in a box from -1 to 1. Corners are written twice. */
const DRAWN: Record<Exclude<Figure, "knot">, Flat> = {
  person: [[-1, 1], [-.92, .62], [-.6, .3], [-.12, .16], [.28, .02], [.46, -.32], [.36, -.74], [0, -.92], [-.36, -.74], [-.46, -.32], [-.28, .02], [.12, .16], [.6, .3], [.92, .62], [1, 1]],
  layers: [[-1, .55], [-1, .55], [0, 1], [0, 1], [1, .55], [1, .55], [.1, .16], [-1, .08], [-1, .08], [0, .5], [0, .5], [1, .08], [1, .08], [.1, -.26], [-1, -.42], [-1, -.42], [0, .04], [0, .04], [1, -.42], [1, -.42], [0, -.9], [0, -.9], [-1, -.42]],
  play: [[-.7, 1], [-.7, 1], [-.7, 0], [-.7, -.95], [-.7, -.95], [.2, -.45], [.95, .05], [.95, .05], [.2, .52], [-.7, 1], [-.7, 1]],
  note: [[-.9, .5], [-1, .82], [-.7, 1], [-.35, .84], [-.3, .5], [-.3, -.2], [-.3, -.85], [-.3, -.85], [.3, -.98], [.9, -1.1], [.9, -1.1], [.9, -.3], [.9, .4], [.62, .66], [.3, .5], [.42, .22], [.9, .3]],
  tick: [[-1, .1], [-.7, .38], [-.3, .82], [-.3, .82], [.3, 0], [1, -.95]],
  question: [[-.1, 1.1], [.14, .98], [0, .8], [-.18, .94], [.02, 1.1], [.12, .8], [.02, .3], [.16, -.04], [.56, -.36], [.56, -.78], [.14, -1.06], [-.34, -.98], [-.62, -.6]],
  cup: [[-1.05, 1], [-.3, 1.04], [.5, 1], [.62, .7], [.72, -.5], [.72, -.5], [0, -.62], [-.8, -.5], [-.8, -.5], [-.7, .5], [-.4, .86], [.3, .86], [.64, .5], [1.1, .3], [1.14, -.16], [.74, -.2]],
  bolt: [[-.5, 1.05], [-.5, 1.05], [-.12, .1], [-.12, .1], [-.74, .1], [-.74, .1], [.3, -1.05], [.3, -1.05], [.06, -.24], [.06, -.24], [.76, -.24], [.76, -.24], [-.5, 1.05], [-.5, 1.05]],
  moon: [[.86, .5], [.2, 1], [-.56, .82], [-.98, .1], [-.72, -.68], [-.08, -1], [-.08, -1], [-.34, -.3], [.06, .36], [.86, .5], [.86, .5]],
  sun: Array.from({ length: 29 }, (_, i) => { const a = 2.4 + i / 28 * 5, r = i % 4 === 2 ? 1.08 : .62; return [Math.cos(a) * r, Math.sin(a) * r] as const; }),
  sheet: [[-1, .7], [-1, .7], [-1, -.7], [-1, -.7], [1, -.7], [1, -.7], [1, .7], [1, .7], [-1, .7], [-1, .7], [-1, -.32], [-1, -.32], [1, -.32]],
};
export const FIGURES = ["knot", ...Object.keys(DRAWN)] as Figure[];
const shape = (figure: Figure): readonly Point[] => figure === "knot" ? KNOT : DRAWN[figure].map(([x, y], i, all) => [x, y, .12 * Math.sin(i / all.length * 9)]);

const span = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
/**
 * A smooth line through every point. No bend is wider than its shorter side, so a point that is written
 * twice is a clean corner. `before` and `after` only turn the ends towards what comes next.
 */
export function spline(points: readonly Point[], per: number, before = points[0], after = points[points.length - 1]): Point[] {
  const all = [before, ...points, after], line: Point[] = [];
  const lean = all.map((p, i) => { const a = all[i - 1] ?? p, b = all[i + 1] ?? p, k = Math.min(span(a, p) || Infinity, span(p, b) || Infinity) / (span(a, b) || 1); return i && i < all.length - 1 && span(a, p) && span(p, b) ? [0, 1, 2].map(j => (b[j] - a[j]) * k) : [0, 0, 0]; });
  for (let i = 1; i < all.length - 2; i++) for (let j = 0; j < per; j++) {
    const t = j / per, u = 1 - t, p = all[i], q = all[i + 1], m = lean[i], n = lean[i + 1];
    line.push([0, 1, 2].map(k => p[k] * u * u * (1 + 2 * t) + q[k] * t * t * (3 - 2 * t) + m[k] * t * u * u - n[k] * t * t * u) as Point);
  }
  line.push(points[points.length - 1]);
  return line;
}
/** The same line in `n` points at even distances. */
export function even(line: readonly Point[], n: number): Point[] {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + span(line[i - 1], line[i]));
  const total = far[far.length - 1], points: Point[] = [];
  for (let i = 0, at = 0; i < n; i++) {
    const want = total * i / (n - 1);
    while (at < line.length - 2 && far[at + 1] < want) at++;
    const t = (want - far[at]) / (far[at + 1] - far[at] || 1);
    points.push([0, 1, 2].map(k => line[at][k] + (line[at + 1][k] - line[at][k]) * Math.min(1, Math.max(0, t))) as Point);
  }
  return points;
}
const length = (line: readonly Point[]) => line.reduce((sum, p, i) => i ? sum + span(line[i - 1], p) : 0, 0);
const STEP = 7;
const run = (points: readonly Point[], before?: Point, after?: Point) => { const line = spline(points, 14, before, after); return even(line, Math.max(2, Math.round(length(line) / STEP))); };

/** The middle stretch: from the margin beside the answer, through the figure, to where the apps begin. */
export function figureLine(room: Room, figure: Figure): Point[] {
  const { figure: { x, y, r }, w, h } = room, [enter, leave] = ends(room);
  const points = shape(figure).map(([a, b, c]) => hang(x + a * r, y + b * r, c * r * .9, w, h));
  return even(spline([enter, ...points, leave], 8, [enter[0], enter[1] + 40, enter[2]], railPoint(room, 0, 0)), FIGURE_POINTS);
}
const ends = (room: Room): [Point, Point] => {
  const { figure: { x, y, r }, field, w, h, upright } = room, rail = room.rails[0];
  return [hang(field.x - (upright ? 9 : 14), y + r * .95, 0, w, h), upright ? hang(x + r * 1.75, y - r * 1.1, 0, w, h) : hang(Math.min(rail.x0 - 30, x + r * 2.6), rail.y - 5, 0, w, h)];
};

export type Cord = { points: Point[]; /** Index of the first point of the figure, of the underline's two ends, and of every tag. */ figure: number; field: [number, number]; tags: number[] };
/**
 * The whole cord. On a wide page it starts at the sword and ends round the cup. Upright, where both are out
 * of sight, it starts at the field and is tied to the glasses' stand at its other end. `tie` and `cup` are
 * those real places in air units.
 */
export function layCord(room: Room, tags: number, tie: Point, cup: Point, middle: readonly Point[]): Cord {
  const { field, figure: { x, y, r }, w, h, upright } = room, at = (x: number, y: number, z = 0) => hang(x, y, z, w, h), [enter] = ends(room);
  const right = at(field.x + field.w, field.y), left = at(field.x, field.y), far = reach(h) / (reach(h) - tie[2]), grip = [w / 2 + tie[0] * far, h / 2 + tie[1] * far], halves = [1, 2, 3].map(i => at(field.x + field.w * (1 - i / 4), field.y));
  const start = upright
    ? run([at(field.x + field.w + 8, field.y - 26), at(field.x + field.w + 9, field.y - 9), right], undefined, halves[0])
    : run([tie, at(grip[0] + (field.x + field.w + 8 - grip[0]) * .52, grip[1] - 13, -900), at(field.x + field.w + 6, field.y + (grip[1] - field.y) * .56, -420), at(field.x + field.w + 26, field.y + 30, -150), at(field.x + field.w + 17, field.y + 7, -30), right], tie, halves[0]);
  const under = run([right, ...halves, left], at(field.x + field.w + 60, field.y), at(field.x - 60, field.y)), side = field.x - (upright ? 9 : 14), up = run([left, at(field.x - (upright ? 6 : 9), field.y - 6), at(side, field.y - 20), at(side, (field.y + y) / 2 + r), enter], halves[2], middle[4]);
  const points = [...start, ...under.slice(1), ...up.slice(1)], field2: [number, number] = [start.length - 1, start.length + under.length - 2], figure = points.length;
  points.push(...middle);
  const marks: number[] = [], from = points.length;
  room.rails.forEach((_, i) => {
    const row = Array.from({ length: 121 }, (_, j) => railPoint(room, i, j / 120)), last = points[points.length - 1], join = i ? run([last, at(room.rails[i].x0 + (room.rails[i].x0 > w / 2 ? 9 : -9), (room.rails[i - 1].y + room.rails[i].y) / 2), row[0]], points[points.length - 30], row[20]) : run(upright ? [last, at(x + r * 3.4, y - r * 1.36), at(w - 32, y - r * 1.36), at(w - 9, y - r * .5), at(w - 9, room.rails[0].y - 22), row[0]] : [last, row[0]], points[points.length - 30], row[20]);
    points.push(...join.slice(1), ...row.slice(1));
  });
  // Every tag hangs where the cord really is.
  for (let i = 0; i < tags; i++) {
    const { rail, u } = tagPlace(room, i, tags), [x, y] = railPoint(room, rail, u);
    let best = from, near = Infinity;
    for (let j = from; j < points.length; j++) { const d = Math.hypot(points[j][0] - x, points[j][1] - y); if (d < near) { near = d; best = j; } }
    marks.push(best);
  }
  const last = points[points.length - 1], tail = points[points.length - 14], rail = room.rails[room.rails.length - 1], edge = rail.x1 > w / 2 ? 1 : -1;
  points.push(...run(upright
    ? [last, at(rail.x1 + 9 * edge, rail.y + 16), at(rail.x1 + 6 * edge, rail.y + 60), at(w / 2 + (rail.x1 - w / 2) * .5, (rail.y + h - 150) / 2 + 30, -200), tie]
    : edge < 0 ? [last, at(rail.x1 - 6, rail.y + 9), at(rail.x1 - 4, rail.y + 32, -40), at(rail.x1 + 60, h * .56, -420), cup]
    : [last, at(rail.x1 + 15 * edge, rail.y + 7, 90), at(rail.x1 + 22 * edge, rail.y + 26, 80), at(rail.x1 + 24 * edge, h * .36, -60), at(rail.x1 + 4 * edge, h * .64, -640), cup], tail).slice(1));
  return { points, figure, field: field2, tags: marks };
}
