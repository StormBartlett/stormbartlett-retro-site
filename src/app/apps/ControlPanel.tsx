"use client";

import { useEffect, useState } from "react";
import {
  ACCENTS,
  DEFAULT_DESKTOP_PREFERENCES,
  DESKTOP_PREFERENCES_EVENT,
  WALLPAPERS,
  hydrateDesktopPreferences,
  isDesktopPreferenceStorageAvailable,
  systemPrefersReducedMotion,
  updateDesktopPreferences,
  type DesktopPreferences,
} from "./desktopPreferences";
import styles from "./ControlPanel.module.css";

export { hydrateDesktopPreferences } from "./desktopPreferences";

export default function ControlPanel() {
  const [settings, setSettings] = useState<DesktopPreferences>({ ...DEFAULT_DESKTOP_PREFERENCES });
  const [systemMotion, setSystemMotion] = useState(false);
  const [canSave, setCanSave] = useState(true);

  useEffect(() => {
    const sync = (event: Event) => {
      setSettings((event as CustomEvent<DesktopPreferences>).detail);
      setSystemMotion(systemPrefersReducedMotion());
      setCanSave(isDesktopPreferenceStorageAvailable());
    };
    window.addEventListener(DESKTOP_PREFERENCES_EVENT, sync);
    hydrateDesktopPreferences();
    return () => window.removeEventListener(DESKTOP_PREFERENCES_EVENT, sync);
  }, []);

  const update = (patch: Partial<DesktopPreferences>) => updateDesktopPreferences(patch);
  return (
    <div className={styles.panel}>
      <fieldset className={styles.fieldset}>
        <legend>Wallpaper</legend>
        <div className={styles.wallpapers}>
          {(Object.keys(WALLPAPERS) as Array<DesktopPreferences["wallpaper"]>).map((id) => {
            const option = WALLPAPERS[id];
            return (
              <button key={id} type="button" className={styles.wallpaperOption} aria-pressed={settings.wallpaper === id}
                onClick={() => update({ wallpaper: id })} aria-label={`${option.label} wallpaper`}>
                <span className={styles.swatch} style={{ backgroundColor: option.color || "var(--ui-desk)", backgroundImage: option.image || "var(--ui-desk-image, none)", backgroundSize: option.size || "var(--ui-desk-size, auto)" }} />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className={styles.fieldset}>
        <legend>Accent</legend>
        <div className={styles.accents}>
          {(Object.keys(ACCENTS) as Array<DesktopPreferences["accent"]>).map((id) => (
            <button key={id} type="button" className={styles.accentOption} aria-pressed={settings.accent === id}
              onClick={() => update({ accent: id })}>
              <span className={styles.accentDot} style={{ backgroundColor: ACCENTS[id].color || "var(--ui-accent)" }} aria-hidden="true" />
              <span>{ACCENTS[id].label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className={styles.toggles}>
        <label className={styles.toggle}>
          <input type="checkbox" checked={settings.scanlines} disabled={settings.reduceEffects}
            onChange={(event) => update({ scanlines: event.target.checked })} />
          <span><strong>Scanlines</strong><small>{settings.reduceEffects ? "Off while effects are reduced" : "On the 1984 screen"}</small></span>
        </label>
        <label className={styles.toggle}>
          <input type="checkbox" checked={settings.reduceEffects} disabled={systemMotion}
            onChange={(event) => update({ reduceEffects: event.target.checked })} />
          <span><strong>Reduce effects</strong><small>{systemMotion ? "Your device asks for this" : "Less motion"}</small></span>
        </label>
        <label className={styles.toggle}>
          <input type="checkbox" checked={settings.sound}
            onChange={(event) => update({ sound: event.target.checked })} />
          <span><strong>Interface sounds</strong><small>Clicks and beeps</small></span>
        </label>
      </div>
      <div className={styles.footer} role="status">{canSave ? "Saved on this device." : "Not saved: storage is unavailable."}</div>
    </div>
  );
}
