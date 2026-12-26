import { useSyncExternalStore } from "react";
import type { HardwareId } from "../hardwareProfiles";
import { readStoredSetting, writeStoredSetting } from "../FullscreenContext";
import { DARK_BY_DEFAULT, THEME_STORAGE_KEY } from "./themeBoot";

/**
 * Light or dark, remembered per generation. A 1984 Mac is white and a 2026 workstation is black
 * until the visitor says otherwise, so one shared switch would make every other era look wrong.
 * `<html class="dark-mode">` stays the single source of truth for CSS.
 */
const listeners = new Set<() => void>();

function savedThemes(): Partial<Record<HardwareId, boolean>> {
  try {
    const value: unknown = JSON.parse(readStoredSetting(THEME_STORAGE_KEY) ?? "{}");
    return value && typeof value === "object" ? value : {};
  } catch { return {}; }
}

export const isDark = () => document.documentElement.classList.contains("dark-mode");

/** Puts the page in the theme this generation was last left in. */
export function applyTheme(era: HardwareId) {
  const saved = savedThemes()[era];
  document.documentElement.classList.toggle("dark-mode", typeof saved === "boolean" ? saved : DARK_BY_DEFAULT[era]);
  listeners.forEach(listener => listener());
}

export function setDark(era: HardwareId, dark: boolean) {
  writeStoredSetting(THEME_STORAGE_KEY, JSON.stringify({ ...savedThemes(), [era]: dark }));
  document.documentElement.classList.toggle("dark-mode", dark);
  listeners.forEach(listener => listener());
}

export function useDarkMode() {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, isDark, () => false);
}
