import * as React from "react";
import { airDesk } from "./airDesk";
import { ARRIVE_AFTER_MS, arriveWorn, glassesOverlay, REMOVE_MS, setWorn, toggleWorn, useWorn } from "./glasses";
import LensRim from "./LensRim";
import styles from "./GlassesView.module.css";
import "./glasses.css";

const Agent = React.lazy(() => import("./Agent"));

const editable = (target: EventTarget | null) => target instanceof HTMLElement && !!target.closest("input,textarea,select,[contenteditable=true],[role=dialog]");
const register = (name: "root" | "chip") => (node: HTMLElement | null) => { glassesOverlay[name] = node; if (node) glassesOverlay.place(); };

/**
 * The glasses' DOM half: the frame round the view, the cord behind the windows, the agent in front of them,
 * and one button to take the glasses off or put them on. The scene moves them all (SpatialScene, airDesk),
 * so this only renders when the state changes.
 */
export function GlassesView({ active, shown }: { active: boolean; shown: boolean }) {
  const worn = useWorn(), [there, setThere] = React.useState(false);
  // The agent stays until its cord has run back to the sword.
  React.useEffect(() => { if (worn) return setThere(true); const timer = setTimeout(() => setThere(false), REMOVE_MS); return () => clearTimeout(timer); }, [worn]);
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
    // A field, the Vim editor and open dialogs keep their own Escape.
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && !editable(event.target)) toggleWorn(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [worn]);
  React.useEffect(() => {
    document.documentElement.toggleAttribute("data-worn", worn);
    return () => document.documentElement.removeAttribute("data-worn");
  }, [worn]);
  if (!shown && !worn && !there) return null;
  return <><div ref={airDesk.hush} className={styles.hush} aria-hidden/><canvas ref={airDesk.canvas} className={styles.cord} aria-hidden/>
  <div ref={register("root")} className={styles.view} data-glasses={worn ? "worn" : "stand"}>
    <div className={styles.lens} aria-hidden><LensRim/></div>
    {(worn || there) && <React.Suspense fallback={null}><Agent worn={worn}/></React.Suspense>}
    <button ref={register("chip")} type="button" className={styles.chip} onClick={toggleWorn}>
      <svg viewBox="0 0 24 24" aria-hidden><path d="M2 9h20M3 9v4a4 4 0 0 0 8 0v-1h2v1a4 4 0 0 0 8 0V9"/></svg>
      {worn ? <>Take off glasses<kbd>Esc</kbd></> : "Put on glasses"}
    </button>
    <span className={styles.status} role="status">{worn ? "You are wearing the glasses. Press Escape to take them off." : ""}</span>
  </div></>;
}
