/** The pure half of the engine: no DOM, no GL. The shader repeats `field`, `join` and `bend` in GLSL: change both together. */
export type Rect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
export type RRect = Rect & {
    r: number;
};
export declare const clamp: (v: number, lo?: number, hi?: number) => number;
export declare const mix: (a: number, b: number, t: number) => number;
/**
 * Corner of a pane. A plain arc meets a straight edge with a jump in curvature, and a lens shows that jump as a kink.
 * So a corner with room to spare is a superellipse of exponent `n`, a little larger than the arc it stands for; a pill keeps its true arc.
 */
export declare function corner({ w, h, r }: RRect): {
    r: number;
    n: number;
};
/** Signed distance to a pane, negative inside. */
export declare function field(px: number, py: number, pane: RRect): number;
/** Smooth union: two drops closer than `k / 2` share a neck, further apart they do not touch each other at all. */
export declare const join: (a: number, b: number, k: number) => number;
/** How far glass of index 1.5 shifts what lies `depth` under a surface of this slope. */
export declare function bend(slope: number, depth: number): number;
/** A damped spring, solved exactly, so a slow frame lands where many fast ones would. Returns [value, velocity]. */
export declare function spring(x: number, v: number, to: number, stiffness: number, damping: number, dt: number): [number, number];
/** Which blur level (0 sharp, each level twice as wide) a frost of 0..1 asks for, equal on every pixel density. */
export declare const frostLevel: (frost: number, dpr: number) => number;
/** WCAG relative luminance of an sRGB colour, 0..1 each. */
export declare const luminance: (r: number, g: number, b: number) => number;
/** The brightest (light ink) or darkest (dark ink) luminance a backdrop may have behind that ink at this contrast. */
export declare const inkLimit: (light: boolean, contrast: number) => number;
export declare const union: (a: Rect | null, b: Rect) => Rect;
export declare const pad: (a: Rect, by: number) => Rect;
/**
 * The part of the canvas that gets a copy of the backdrop, in device px. It moves in steps of 32 px, so the blur levels
 * under it never shimmer, and its size changes rarely, so textures are not made again while a pane moves.
 */
export declare function region(need: Rect, canvasW: number, canvasH: number, last: Rect | null): Rect;
/** Where a new pane of a group starts: a flat drop in the nearest edge of its nearest neighbour. */
export declare function seed(pane: RRect, neighbours: RRect[]): RRect;
