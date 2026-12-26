import { ERAS, setEra } from "../eras";
import { HARDWARE_STORAGE_KEY, type HardwareId } from "../hardwareProfiles";
import { TRANSITION_MS, WARP_MS } from "./timing";
import { readStoredSetting, writeStoredSetting } from "../FullscreenContext";
import { prefersReducedMotion } from "./motion";

/** Asks the 3D desk to change computer; it answers with `setEra` once the model is ready. */
export const ERA_REQUEST_EVENT = "storm-era-request";

/** Records the choice where the 3D view looks for it, so both views open on the same computer. */
function rememberEra(id: HardwareId) {
  const url = new URL(window.location.href);
  if (url.searchParams.has("rig")) {
    url.searchParams.set("rig", id);
    window.history.replaceState(window.history.state, "", url);
  } else if (readStoredSetting(HARDWARE_STORAGE_KEY) !== id) writeStoredSetting(HARDWARE_STORAGE_KEY, id);
}

/**
 * Changes generation from the desktop itself (menus, launcher, workspace buttons). With the 3D desk
 * on screen the hardware leads and the interface follows it; on the flat desktop the interface
 * morphs at once and any 3D desk waiting behind it catches up.
 */
export function changeEra(id: HardwareId, from: HardwareId, inModel: boolean) {
  if (id === from) return;
  if (!inModel) {
    const back = ERAS.findIndex(era => era.id === id) < ERAS.findIndex(era => era.id === from);
    rememberEra(id);
    setEra(id, back ? "warp" : "scan", prefersReducedMotion() ? 0 : back ? WARP_MS : TRANSITION_MS);
  }
  window.dispatchEvent(new CustomEvent<{ id: HardwareId }>(ERA_REQUEST_EVENT, { detail: { id } }));
}
