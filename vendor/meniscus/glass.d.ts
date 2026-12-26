import { type RRect } from "./maths";
export type Picture = HTMLCanvasElement | OffscreenCanvas | HTMLVideoElement | HTMLImageElement | ImageBitmap;
/** Something behind the glass. Sources stack: the first lies at the bottom, and any of them may be transparent. */
export type Source = {
    canvas: Picture;
    x: number;
    y: number;
    w: number;
    h: number;
    /** Read again on every `render()`. Leave it off for a still picture, or for a canvas you hand over with `capture()`. */
    live?: boolean;
    opacity?: number;
};
/** One piece of glass, in CSS px of the glass canvas. A later pane lies on top of an earlier one and replaces it there. */
export type Pane = RRect & {
    /** With an id, a new pane grows out of its nearest neighbour in the group and flows back when it leaves the list. */
    id?: string;
    /** Width of the bent rim in px. Default 14, never more than half the pane. */
    depth?: number;
    /** 0 clear .. 1 milky. */
    frost?: number;
    /** Colour laid into the glass, 0..1 each. */
    tint?: readonly [r: number, g: number, b: number, a: number];
    /** Panes of one group flow together where they come close. */
    group?: number;
    /** Light in the glass itself, in the colour of the tint. */
    glow?: number;
    opacity?: number;
    /** Strength of the contact shadow, 0..1. Default 1; small panes on a bright flat page want less. A group takes it from its first pane. */
    shadow?: number;
    /** Colour of the text on the pane. The glass keeps what shows through at a contrast that this text can be read on. "none" leaves the picture alone. */
    ink?: "light" | "dark" | "none";
    /** Places pane px on canvas px, perspective included. The panes of one group share the matrix of the first. */
    matrix?: DOMMatrixReadOnly;
};
export type GlassOptions = {
    /** Colour under all sources, 0..1 each. Without it the glass is transparent where the sources are. */
    base?: readonly [r: number, g: number, b: number];
    /** Two panes of a group join when the gap between them is under half of this. Default 36 px. */
    flow?: number;
    /** Contrast the glass keeps for the ink. Default 4.5. */
    contrast?: number;
    /** Highest device pixel ratio. Default 2. */
    dpr?: number;
    /** No waves and no growth. Default: what the visitor's system asks for. */
    still?: boolean;
    /** The graphics context went away or came back. After "restored", capture your sources again. */
    onContext?: (state: "lost" | "restored") => void;
};
/** A second sheet of glass, for panes that must lie above something the first canvas lies below. */
export type GlassView = {
    panes(list: readonly Pane[]): void;
    destroy(): void;
};
export type Glass = {
    sources(list: readonly Source[]): void;
    /** Copies one source now. Call it in the same task that drew the canvas. */
    capture(canvas: Picture): void;
    panes(list: readonly Pane[]): void;
    /** Where the light is, in canvas px. The bright edge follows it. */
    light(x: number, y: number): void;
    /** A ring runs out from here. Strength 0..1. */
    touch(x: number, y: number, strength?: number): void;
    /** 0..1. The panes of the group (or all panes) ripple like a liquid on a speaker. */
    voice(level: number, group?: number): void;
    /** Lets the same engine draw panes into another canvas with the same box as the first. Both share the sources, so nothing is read twice. */
    view(canvas: HTMLCanvasElement): GlassView;
    /** Draws if something changed. True while the glass itself still moves and wants another frame. */
    render(now?: number): boolean;
    /** Where a pane with an id is now, while it grows or flows back. `grown` runs from 0 to 1. */
    shape(id: string): (RRect & {
        grown: number;
    }) | null;
    set(options: Partial<Pick<GlassOptions, "base" | "flow" | "contrast" | "still">>): void;
    resize(): void;
    destroy(): void;
};
/** Returns null where the browser has no WebGL2: show a plain pane there. */
export declare function createGlass(canvas: HTMLCanvasElement, options?: GlassOptions): Glass | null;
