import { changeEra } from "./eras/eraSwitch";
import type { HardwareId } from "./hardwareProfiles";

/** True while the visitor looks at the 3D desk (page.tsx hides the flat home then). */
export function in3D() {
  return document.querySelector<HTMLElement>("[data-flat-home]")?.style.display === "none";
}

/** Changes generation from anywhere: the terminal, or the timeline window beside the glasses. */
export function travelTo(id: HardwareId) {
  changeEra(id, (document.documentElement.dataset.era ?? "classic") as HardwareId, in3D());
}
