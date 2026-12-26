import * as React from "react";
import styles from "./GlassesView.module.css";

const small = (w: number, h: number) => w < 700 || h < 520;

/**
 * The outline of the frame as the wearer sees it: both lenses melt into one view, so what is left is
 * a nearly straight brow, two round lower corners and the bridge over the nose between them.
 */
export function framePath(w: number, h: number) {
  const phone = small(w, h), x = w / 2, t = phone ? 4 : 12, top = phone ? 34 : 56, foot = Math.min(phone ? 90 : 170, h * .24);
  const nose = Math.min(phone ? 62 : 170, w * .15), rise = Math.min(phone ? 26 : 46, h * .06), dip = phone ? 3 : 6, right = w - t, low = h - t;
  return [
    `M${x} ${t + dip}`, `Q${x + nose * .6} ${t + dip} ${x + nose} ${t}`, `L${right - top} ${t}`, `Q${right} ${t} ${right} ${t + top}`,
    `L${right} ${low - foot}`, `C${right} ${low - foot * .4} ${right - foot * .5} ${low} ${right - foot * 1.25} ${low}`,
    `L${x + nose * 1.5} ${low}`, `C${x + nose * .75} ${low} ${x + nose * .6} ${low - rise} ${x} ${low - rise}`,
    `C${x - nose * .6} ${low - rise} ${x - nose * .75} ${low} ${x - nose * 1.5} ${low}`, `L${t + foot * 1.25} ${low}`,
    `C${t + foot * .5} ${low} ${t} ${low - foot * .4} ${t} ${low - foot}`, `L${t} ${t + top}`, `Q${t} ${t} ${t + top} ${t}`,
    `L${x - nose} ${t}`, `Q${x - nose * .6} ${t + dip} ${x} ${t + dip}`, "Z",
  ].join("");
}

/** A thin dark frame at the edge of sight. The room carries on outside it, as it does round real glasses. */
export default function LensRim() {
  const [{ w, h }, setSize] = React.useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  React.useEffect(() => {
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const path = framePath(w, h), line = small(w, h) ? 4 : 8, hinge = Math.round(h * .2), phone = small(w, h);
  return <svg className={styles.rim} viewBox={`0 0 ${w} ${h}`} fill="none" aria-hidden="true">
    {/* The arms leave from the hinges, past the corners of the eyes. */}
    {!phone && [0, 1].map(right => <path key={right} transform={right ? `translate(${w} 0) scale(-1 1)` : undefined} d={`M-4 ${hinge}h12v44h-12z`} fill="#141b26"/>)}
    <path d={path} stroke="#0b1018" strokeWidth={line}/>
    {/* Light on the frame's inner edge. */}
    <path d={path} stroke="#8796ab" strokeOpacity=".55" strokeWidth="1"/>
  </svg>;
}
