import * as React from "react";
import { createPortal } from "react-dom";
import { agentsBox, ARRIVE_AFTER_MS, arriveWorn, glassesOverlay, setWorn, toggleWorn, useWorn } from "./glasses";
import LensRim from "./LensRim";
import styles from "./GlassesView.module.css";
import "./glasses.css";

const AgentsPanel = React.lazy(() => import("./AgentsPanel"));
const watchSize = (listener: () => void) => { window.addEventListener("resize", listener); return () => window.removeEventListener("resize", listener); };
/** Size of the agents' pane as "width,height", or "" where there is no room for it. */
const agentsSize = () => { const box = agentsBox(window.innerWidth, window.innerHeight); return box ? `${box.width},${box.height}` : ""; };

const editable = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest("input,textarea,select,[contenteditable=true],[role=dialog]");
const register = (name: "root" | "chip") => (node: HTMLElement | null) => { glassesOverlay[name] = node; if (node) glassesOverlay.place(); glassesOverlay.changed?.(); };

/**
 * The glasses' DOM half: the frame round the view, and one button to take them off or put them on.
 * The scene places both (SpatialScene), so this only renders when the state changes.
 */
export function GlassesView({ active, shown }: { active: boolean; shown: boolean }) {
  const worn = useWorn(), [agentsWidth, agentsHeight] = React.useSyncExternalStore(watchSize, agentsSize, () => "").split(",");
  React.useEffect(() => { if (!active) setWorn(false); }, [active]);
  React.useEffect(() => {
    if (!active || !shown) return;
    // Seen on the stand for a moment first; without motion there is nothing to wait for.
    const calm = document.documentElement.dataset.reduceEffects === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(arriveWorn, calm ? 0 : ARRIVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [active, shown]);
  React.useEffect(() => {
    if (!worn) return;
    // A field, the Vim editor, open dialogs and open menus keep their own Escape. The menus have closed by the time this hears of it, so look first.
    let menu = false;
    const before = (event: KeyboardEvent) => { if (event.key === "Escape") menu = !!document.querySelector(".storm-desktop :is(.menu.is-open,.context-menu,.app-launcher)"); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !menu && !editable(event.target)) toggleWorn(); };
    window.addEventListener("keydown", before, true); window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("keydown", before, true); window.removeEventListener("keydown", escape); };
  }, [worn]);
  React.useEffect(() => {
    document.documentElement.toggleAttribute("data-worn", worn);
    return () => document.documentElement.removeAttribute("data-worn");
  }, [worn]);
  // It lies outside the 3D stage, so it has to leave with it when the desktop fills the page.
  if (!active || (!shown && !worn)) return null;
  // Beside the page's own bar rather than inside the 3D stage, so that one sheet of glass can lie behind both.
  return createPortal(<div ref={register("root")} className={styles.view} data-glasses={worn ? "worn" : "stand"} style={{ "--agents-w": `${agentsWidth}px`, "--agents-h": `${agentsHeight}px` } as React.CSSProperties}>
    <div className={styles.lens} aria-hidden><LensRim/></div>
    {worn && active && agentsWidth && <React.Suspense fallback={null}><AgentsPanel/></React.Suspense>}
    <button ref={register("chip")} type="button" data-pane className={styles.chip} onClick={toggleWorn}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M2 9h20M3 9v4a4 4 0 0 0 8 0v-1h2v1a4 4 0 0 0 8 0V9"/></svg>
      {worn ? <>Take off glasses<kbd>Esc</kbd></> : "Put on glasses"}
    </button>
    <span className={styles.status} role="status">{worn ? "You are wearing the glasses. Press Escape to take them off." : ""}</span>
  </div>, document.querySelector(".crt .content") ?? document.body);
}
