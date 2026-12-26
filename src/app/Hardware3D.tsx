"use client";

/** The 3D desk's code. Rendering `Hardware3DLink` on the server puts these files in the page's head, so they arrive beside the page instead of after it has run. */
export { default, preloadHardware } from "./OldMac3D";
export const Hardware3DLink = () => null;
