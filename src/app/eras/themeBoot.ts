import type { HardwareId } from "../hardwareProfiles";

export const THEME_STORAGE_KEY = "storm-theme-v1";
export const DARK_BY_DEFAULT: Record<HardwareId, boolean> = { classic: false, laptop: false, rgb: true, spatial: true };

/** Inline, pre-paint copy of `applyTheme`. Runs after ERA_BOOT_SCRIPT has set `data-era`. */
export const THEME_BOOT_SCRIPT = `try{var h=document.documentElement,d=${JSON.stringify(DARK_BY_DEFAULT)}[h.dataset.era];try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||"{}")[h.dataset.era];if(typeof s==="boolean")d=s}catch(e){}h.classList.toggle("dark-mode",!!d)}catch(e){}`;
