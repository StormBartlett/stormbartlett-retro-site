"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_HARDWARE, HARDWARE_PROFILES, HARDWARE_STORAGE_KEY, hardwareProfile, type HardwareId } from "./hardwareProfiles";
import { readStoredSetting } from "./FullscreenContext";

/**
 * Each computer is a generation of interface. `<html data-era>` carries the current one, so the
 * whole site (HUD, backdrop, live desktop, flat desktop) restyles from CSS alone.
 */
export type Era = { id: HardwareId; numeral: string; name: string; year: string; os: string };

export const ERAS: Era[] = [
  { id: "classic", numeral: "I", name: "Classic", year: "1984", os: "Storm System 1" },
  { id: "laptop", numeral: "II", name: "Laptop", year: "2001", os: "Storm OS X" },
  { id: "rgb", numeral: "III", name: "Workstation", year: "2026", os: "Storm OS" },
  { id: "spatial", numeral: "IV", name: "Glasses", year: "2029", os: "Storm Spatial" },
];

export const era = (id: HardwareId) => ERAS.find(entry => entry.id === id) ?? ERAS[0];

export const ERA_EVENT = "storm-era";
export type EraChange = { from: HardwareId; to: HardwareId; mode: "scan" | "warp" | "boot"; duration: number };

/** The generation a visit starts on: a `?rig=` link, then the saved computer, then the workstation. */
export function initialEra(): HardwareId {
  const linked = new URLSearchParams(window.location.search).get("rig");
  return HARDWARE_PROFILES.find(profile => profile.id === linked)?.id ?? hardwareProfile(readStoredSetting(HARDWARE_STORAGE_KEY)).id;
}

let current: HardwareId | null = null;
const listeners = new Set<() => void>();
const snapshot = () => current ??= initialEra();

/** Called when a switch starts, so the interface morphs in step with the hardware. */
export function setEra(id: HardwareId, mode: EraChange["mode"] = "boot", duration = 0) {
  const from = snapshot();
  current = id;
  // The morph measures the old look first. Changing `data-era` before that would restyle the whole page twice.
  if (from !== id) window.dispatchEvent(new CustomEvent<EraChange>(ERA_EVENT, { detail: { from, to: id, mode, duration } }));
  document.documentElement.dataset.era = id;
  if (from !== id) listeners.forEach(listener => listener());
}

/** The current generation. The default one on the server and during hydration. */
export function useEra(): HardwareId {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, snapshot, () => DEFAULT_HARDWARE);
}
