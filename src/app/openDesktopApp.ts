export const OPEN_APP_EVENT = "storm-open-app";
export const TIDY_WINDOWS_EVENT = "storm-tidy-windows";

/** Opens a desktop app from outside the desktop: a 3D window, a discovery, the console. */
export function openDesktopApp(id: string) {
  window.dispatchEvent(new CustomEvent<{ id: string }>(OPEN_APP_EVENT, { detail: { id } }));
}

/** Puts the open windows side by side. */
export function tidyWindows() { window.dispatchEvent(new Event(TIDY_WINDOWS_EVENT)); }
