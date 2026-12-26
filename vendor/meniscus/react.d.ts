import * as React from "react";
import { type Glass as Engine, type GlassOptions, type Pane, type Source } from "./glass";
export type StageHandle = {
    /** The engine, or null without WebGL2. */
    engine: Engine | null;
    /** Measures the panes and draws one frame now. Call it from your own loop, in the task that drew a source. */
    render(now?: number): boolean;
    /** Measures and draws for at least this many ms: for a move the stage cannot see by itself. */
    wake(ms?: number): void;
};
export type GlassStageProps = Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & GlassOptions & {
    sources?: readonly Source[];
    /** "auto" draws when something changes; "manual" draws only when you call `render()` on the handle. */
    loop?: "auto" | "manual";
    /** The light follows the pointer. Default true. */
    follow?: boolean;
    handle?: React.Ref<StageHandle>;
    children?: React.ReactNode;
};
/** One shared canvas behind its children. Every `<Glass>` inside is drawn on it. */
export declare function GlassStage({ sources, loop, follow, handle, base, flow, contrast, dpr, still, onContext, style, children, ...rest }: GlassStageProps): React.JSX.Element;
export type GlassProps = Pick<Pane, "depth" | "frost" | "tint" | "group" | "glow" | "opacity" | "shadow" | "ink"> & {
    /** Corner radius in px. Default: the element's own border-radius. */
    radius?: number;
    /** Grow out of the group on arrival. Default: true in a group. `--grown` on the element runs from 0 to 1. */
    grow?: boolean;
};
type As<T extends React.ElementType> = GlassProps & {
    as?: T;
} & Omit<React.ComponentPropsWithoutRef<T>, keyof GlassProps | "as"> & {
    ref?: React.Ref<HTMLElement>;
};
/** An element with glass behind it. Its content stays sharp DOM on top. */
export declare function Glass<T extends React.ElementType = "div">({ as, radius, depth, frost, tint, group, glow, opacity, shadow, ink, grow, ref, style, ...rest }: As<T> & {
    style?: React.CSSProperties;
}): React.JSX.Element;
export {};
