/**
 * Words typed at the site itself rather than into a box. Returns a feeder: give it one key at a
 * time and it answers with the word that key completed. Longer words win over shorter ones.
 */
export function createWordMatcher<T extends string>(words: readonly T[], pause = 2500) {
  const ordered = [...words].sort((a, b) => b.length - a.length), longest = ordered[0]?.length ?? 0;
  let typed = "", last = -Infinity;
  return (key: string, now: number): T | null => {
    // Named keys (Shift, ArrowUp, Escape) end the word; so does a long pause.
    if (key.length !== 1) { if (key !== "Shift" && key !== "CapsLock") typed = ""; return null; }
    if (now - last > pause) typed = "";
    last = now;
    typed = (typed + key.toLowerCase()).slice(-longest);
    const word = ordered.find(candidate => typed.endsWith(candidate)) ?? null;
    if (word) typed = "";
    return word;
  };
}

/** Anything that wants the keyboard for itself: fields, editors, dialogs, and an app that takes keys. */
export function wantsKeys(target: EventTarget | null) {
  return target instanceof Element && !!target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=dialog],[role=application],canvas[tabindex]");
}

/** Apps that play with the bare keyboard. While one is in front, letters belong to it. */
export const KEYBOARD_APPS: ReadonlySet<string> = new Set(["snake", "star-patrol", "balloon-bastion", "mossblade", "falling-sand", "sound-lab", "pixel-studio", "calculator", "about", "todo"]);

/** The hours that count as the middle of the night. */
export const isNight = (date: Date) => date.getHours() < 5;
