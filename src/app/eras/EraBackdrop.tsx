"use client";

import MatrixBackground from "../MatrixBackground";

/** The room behind the desk: the same rain for every computer, so it never stops or changes with the year. */
export default function EraBackdrop() {
  return <div className="backdrop" aria-hidden="true"><MatrixBackground opacity={.5} density={.8} background="#050608" zIndex={0} /></div>;
}
