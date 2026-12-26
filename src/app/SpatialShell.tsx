import * as React from "react";
import type { GlassDesk } from "./glassDesk";
import VoiceControl from "./VoiceControl";
import { DESKTOP_PREFERENCES_EVENT } from "./apps/desktopPreferences";

const watch = (listener: () => void) => { window.addEventListener(DESKTOP_PREFERENCES_EVENT, listener); return () => window.removeEventListener(DESKTOP_PREFERENCES_EVENT, listener); };
/** Reduced effects and reduced transparency both ask for a wall instead of a window. */
const plain = () => document.documentElement.dataset.reduceEffects === "true" || matchMedia("(prefers-reduced-transparency: reduce)").matches;

/** What only the 2029 desktop has: real glass behind its panes, and the voice control at the end of its bar. */
export default function SpatialShell({ root, model, onToggleView }: { root: React.RefObject<HTMLDivElement | null>; model: boolean; onToggleView: () => void }) {
  const solid = React.useSyncExternalStore(watch, plain, () => true), glass = React.useRef<GlassDesk | null>(null);
  React.useEffect(() => {
    if (solid) return;
    let gone = false, desk: GlassDesk | null = null, install = () => {};
    // The library comes only for this, and only when it can draw.
    void import("./glassDesk").then(({ installGlass }) => {
      // The desktop may still be on its way into the panel: page.tsx reports its arrival as a resize.
      install = () => { if (gone || desk || !root.current || (model && !root.current.closest(".model-screen-html"))) return; glass.current = desk = installGlass(root.current, model); };
      install();
    }).catch(() => {});
    const arrived = () => install();
    window.addEventListener("resize", arrived);
    return () => { gone = true; window.removeEventListener("resize", arrived); desk?.destroy(); glass.current = null; };
  }, [root, model, solid]);
  const ripple = React.useCallback((level: number) => glass.current?.voice(level), []);
  return <VoiceControl model={model} onLevel={ripple} onToggleView={onToggleView}/>;
}
