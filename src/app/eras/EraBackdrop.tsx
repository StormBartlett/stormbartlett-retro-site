"use client";

import { useEffect, useState } from "react";
import { ERA_EVENT, useEra, type EraChange } from "../eras";
import type { HardwareId } from "../hardwareProfiles";
import MatrixBackground from "../MatrixBackground";
import DitherRain from "./DitherRain";
import { nextEras } from "./eraMorph";

/** The next room is painted once, unseen, before anybody asks for it: its picture is decoded and its glyphs are drawn. */
const WAIT_MS = 1800, STAY_MS = 700;

/** The room behind the desk, one per generation. */
function Room({ era }: { era: HardwareId }) {
  if (era === "classic") return <DitherRain />;
  if (era === "rgb") return <MatrixBackground opacity={.5} density={.8} background="#050608" zIndex={0} />;
  if (era === "laptop") return <div className="backdrop-aqua"><i /><i /><i /></div>;
  return <div className="backdrop-space"><i /><i /><b /></div>;
}

/** Crossfades rooms over the length of the hardware switch; only the current one keeps running. */
export default function EraBackdrop() {
  const era = useEra();
  const [leaving, setLeaving] = useState<{ era: HardwareId; duration: number } | null>(null);
  useEffect(() => {
    let timer = 0;
    const onEra = (event: Event) => {
      const { from, duration } = (event as CustomEvent<EraChange>).detail;
      window.clearTimeout(timer);
      if (!duration) { setLeaving(null); return; }
      setLeaving({ era: from, duration });
      timer = window.setTimeout(() => setLeaving(null), duration + 60);
    };
    window.addEventListener(ERA_EVENT, onEra);
    return () => { window.clearTimeout(timer); window.removeEventListener(ERA_EVENT, onEra); };
  }, []);
  const [waiting, setWaiting] = useState<HardwareId | null>(null);
  useEffect(() => {
    const come = window.setTimeout(() => setWaiting(nextEras(era)[0] ?? null), WAIT_MS), go = window.setTimeout(() => setWaiting(null), WAIT_MS + STAY_MS);
    return () => { window.clearTimeout(come); window.clearTimeout(go); };
  }, [era]);
  return <div className="backdrop" aria-hidden="true">
    <div key={era} className="backdrop-room" data-room={era}><Room era={era} /></div>
    {waiting && waiting !== era && waiting !== leaving?.era && <div key={`${waiting}?`} className="backdrop-room is-waiting"><Room era={waiting} /></div>}
    {leaving && leaving.era !== era && <div key={leaving.era} className="backdrop-room is-leaving" data-room={leaving.era} style={{ animationDuration: `${leaving.duration}ms` }}><Room era={leaving.era} /></div>}
  </div>;
}
