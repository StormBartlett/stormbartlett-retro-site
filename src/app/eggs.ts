"use client";

import { useSyncExternalStore } from "react";

/** `note` is shown once found. A `bonus` egg depends on luck (the time of day), so the reward does not wait for it. */
export type Egg = { name: string; hint: string; note?: string; bonus?: boolean };

/**
 * Hidden things to find. Anything on the site can call `findEgg("id")`; EasterEggs.tsx shows the
 * discovery and the collection. Add an entry here before using a new id. `hint` is shown while an
 * egg is still locked, so it must not give the answer away.
 */
export const EGGS = {
  sword: { name: "Sword", hint: "Something on the desk can be pulled out.", note: "You pulled the sword and went back to 1984." },
  button: { name: "Red button", hint: "Something on the stone can be pressed.", note: "You pressed the button on the stone and went to the next computer." },
  konami: { name: "Konami code", hint: "Up, up, down, down.", note: "You entered the Konami code." },
  runes: { name: "Runes", hint: "One button also works when it is held down.", note: "You held the stone button until all four runes lit up." },
  worn: { name: "Without glasses", hint: "In 2029, take something off.", note: "You took the glasses off and put them back on." },
  timetravel: { name: "Time travel", hint: "The terminal can go to another year.", note: "You used timetravel in the terminal." },
  fastfetch: { name: "System info", hint: "Ask the terminal what hardware it runs on.", note: "You ran fastfetch." },
  smi: { name: "GPU status", hint: "Ask the terminal about the graphics card.", note: "You ran nvidia-smi." },
  train: { name: "Steam train", hint: "Mistype ls in the terminal.", note: "You ran sl." },
  cow: { name: "Talking cow", hint: "A terminal animal can say things for you.", note: "You ran cowsay." },
  vim: { name: "Out of Vim", hint: "Open an editor in the terminal, then leave it.", note: "You got out of Vim." },
  sandwich: { name: "Sandwich", hint: "Ask the terminal for lunch, as root.", note: "You ran sudo make me a sandwich." },
  saver: { name: "Screensaver", hint: "Leave the page alone for a while.", note: "You left the page alone until the screensaver started." },
  storm: { name: "Thunderstorm", hint: "Type the owner's first name anywhere on the page.", note: "You typed storm." },
  hello: { name: "Greeting", hint: "Type the word on the first Mac's screen.", note: "You typed hello." },
  xyzzy: { name: "Magic word", hint: "Type the magic word from Colossal Cave Adventure.", note: "You typed xyzzy." },
  console: { name: "Developer console", hint: "Look in the browser's developer tools.", note: "You called relic() in the console." },
  overclock: { name: "Water pump", hint: "Press the pump in the tall case.", note: "You pressed the pump." },
  homelab: { name: "Mini PC", hint: "Press the power button on the smallest computer.", note: "You switched the mini PC on." },
  tempest: { name: "Whirlpool", hint: "Keep stirring the coffee.", note: "You stirred the coffee into a storm." },
  refill: { name: "Refills", hint: "Refill an empty cup, more than once.", note: "You had every kind of refill." },
  owl: { name: "Night visit", hint: "Visit between midnight and five.", note: "You visited in the middle of the night.", bonus: true },
} satisfies Record<string, Egg>;

export type EggId = keyof typeof EGGS;
export const EGG_IDS = Object.keys(EGGS) as EggId[];
export const egg = (id: EggId): Egg => EGGS[id];
/** The eggs that count towards the reward. */
export const REQUIRED_EGGS = EGG_IDS.filter(id => !egg(id).bonus);
export const allEggsFound = (found: readonly EggId[]) => REQUIRED_EGGS.every(id => found.includes(id));
export const EGG_EVENT = "storm-egg";
const STORAGE_KEY = "storm-eggs-v1";
const NONE: readonly EggId[] = [];

let found: readonly EggId[] | null = null;
const listeners = new Set<() => void>();

function load(): readonly EggId[] {
  if (found) return found;
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    found = Array.isArray(saved) ? [...new Set(saved)].filter((id): id is EggId => typeof id === "string" && Object.hasOwn(EGGS, id)) : NONE;
  } catch { found = NONE; }
  return found;
}

/** Records a discovery. Returns true, and fires `storm-egg`, only the first time. */
export function findEgg(id: EggId): boolean {
  const before = load();
  if (before.includes(id)) return false;
  found = [...before, id];
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(found)); } catch { /* Lasts for this visit. */ }
  listeners.forEach(listener => listener());
  window.dispatchEvent(new CustomEvent<{ id: EggId }>(EGG_EVENT, { detail: { id } }));
  return true;
}

export const foundEggs = load;

export function resetEggs() {
  found = NONE;
  try { window.localStorage.removeItem(STORAGE_KEY); } catch {}
  listeners.forEach(listener => listener());
}

export function useFoundEggs(): readonly EggId[] {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, load, () => NONE);
}
