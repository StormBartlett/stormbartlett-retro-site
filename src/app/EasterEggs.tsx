"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { allEggsFound, EGG_EVENT, EGG_IDS, findEgg, foundEggs, type EggId } from "./eggs";
import { createWordMatcher, isNight, KEYBOARD_APPS, wantsKeys } from "./eggKeys";
import { useWorn } from "./glasses";
import { SHOW_SAVER_EVENT } from "./relics/events";

// Everything seen is fetched on first use; only the listeners ship with the page.
const EggToast = dynamic(() => import("./relics/EggToast"), { ssr: false });
const Weather = dynamic(() => import("./relics/Weather"), { ssr: false });
const Hello = dynamic(() => import("./relics/Hello"), { ssr: false });
const ScreenSaver = dynamic(() => import("./relics/ScreenSaver"), { ssr: false });

const WORDS = ["storm", "hello", "xyzzy"] as const;
const TOAST_MS = 5600;
const IDLE_MS = 90_000;
type Toast = { id: EggId; count: number; complete: boolean };

function greetDevelopers() {
  Object.assign(window, { relic: () => findEgg("console") ? "Easter egg found." : "Already found." });
  console.log("%cStorm Bartlett%c\nBuilt with Next.js, React Three Fiber and a Rust WebGPU renderer.\n%d easter eggs are hidden on this site. One of them: relic()", "font:700 20px sans-serif", "font:13px/1.6 ui-monospace,monospace", EGG_IDS.length);
}

/** Discovery toasts and site-wide secrets. Mounted once by page.tsx, in both views; `flat` is the full-screen desktop. */
export default function EasterEggs({ flat = false }: { flat?: boolean }) {
  const [queue, setQueue] = useState<Toast[]>([]);
  const [effect, setEffect] = useState<{ name: "storm" | "hello"; key: number } | null>(null);
  const [saver, setSaver] = useState<"idle" | "asked" | null>(null);
  const greeted = useRef(false);
  const toast = queue[0], waiting = queue.length > 1, worn = useWorn();

  useEffect(() => {
    const discovered = (event: Event) => {
      const { id } = (event as CustomEvent<{ id: EggId }>).detail, found = foundEggs();
      setQueue(list => [...list, { id, count: found.length, complete: allEggsFound(found) }]);
    };
    window.addEventListener(EGG_EVENT, discovered);
    if (!greeted.current) { greeted.current = true; greetDevelopers(); }
    // Late visitors find this one by being here, once they have settled in.
    const night = setTimeout(() => { if (isNight(new Date()) && !document.hidden) findEgg("owl"); }, 12_000);
    return () => { window.removeEventListener(EGG_EVENT, discovered); clearTimeout(night); };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setQueue(list => list.slice(1)), waiting ? TOAST_MS / 2 : TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, waiting]);

  useEffect(() => {
    let front: string | null = null;
    const match = createWordMatcher(WORDS);
    const focus = (event: Event) => { front = (event as CustomEvent<{ id: string | null }>).detail?.id ?? null; };
    const key = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.repeat || event.defaultPrevented) return;
      if (wantsKeys(event.target) || wantsKeys(document.activeElement) || (front && KEYBOARD_APPS.has(front))) return;
      const word = match(event.key, event.timeStamp);
      if (!word) return;
      findEgg(word);
      if (word !== "xyzzy") setEffect({ name: word, key: event.timeStamp });
    };
    window.addEventListener("storm-app-focus", focus);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("storm-app-focus", focus); window.removeEventListener("keydown", key); };
  }, []);

  useEffect(() => {
    let touched = performance.now(), asked = 0;
    // The same key press that asked for the saver must not end it.
    const wake = () => { touched = performance.now(); if (touched - asked > 700) setSaver(null); };
    const show = () => { asked = performance.now(); setSaver("asked"); };
    const check = setInterval(() => {
      if (document.hidden) { touched = performance.now(); return; }
      if (performance.now() - touched < IDLE_MS || wantsKeys(document.activeElement)) return;
      if (document.documentElement.dataset.reduceEffects === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      setSaver(value => value ?? "idle");
    }, 5000);
    const events = ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach(name => window.addEventListener(name, wake, { passive: true, capture: true }));
    window.addEventListener(SHOW_SAVER_EVENT, show);
    return () => { clearInterval(check); events.forEach(name => window.removeEventListener(name, wake, true)); window.removeEventListener(SHOW_SAVER_EVENT, show); };
  }, []);
  useEffect(() => { if (saver) findEgg("saver"); }, [saver]);

  return <>
    {effect?.name === "storm" && <Weather key={effect.key} onDone={() => setEffect(null)}/>}
    {effect?.name === "hello" && <Hello key={effect.key} onDone={() => setEffect(null)}/>}
    {saver && <ScreenSaver/>}
    {/* Announced politely, and never in the way of a click or of the window that caused it. */}
    <div role="status" aria-live="polite" style={{ position: "fixed", zIndex: 10060, left: 12, right: flat ? 20 : 12, ...(flat ? { bottom: "calc(env(safe-area-inset-bottom) + 96px)" } : { top: `calc(env(safe-area-inset-top) + ${worn ? 92 : 58}px)` }), display: "flex", justifyContent: flat ? "flex-end" : "center", pointerEvents: "none" }}>
      {toast && <EggToast key={toast.id} {...toast}/>}
    </div>
  </>;
}
