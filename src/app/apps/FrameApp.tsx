"use client";

import { useEffect, useRef } from "react";
import { glassGuests, type Guest } from "../glassGuests";

/** What the page in public/debug/blog reads from its frame (boot.js). */
type Look = { era: string; dark: boolean; vars: Record<string, string>; faces: string };
type Desk = { look(): Look; changed(listener: (look: Look) => void): void; /** False where the desktop has no glass to give. */ glass(cards: Guest[], moved: boolean): boolean };

const VARS = ["--ui-solid", "--ui-paper-2", "--ui-ink", "--ui-ink-soft", "--ui-line-soft", "--ui-line-strong", "--ui-radius", "--ui-accent", "--ui-on-accent", "--ui-hover", "--ui-cursor", "--ui-font", "--ui-font-title", "--ui-font-text", "--ui-btn", "--ui-btn-ink", "--ui-btn-border", "--ui-btn-shadow", "--ui-btn-go", "--ui-btn-go-ink"];

/** The site's own font files, for a page that has none of its style sheets. */
function fontFaces() {
  const faces: string[] = [];
  for (const sheet of document.styleSheets) {
    try { for (const rule of sheet.cssRules) if (rule instanceof CSSFontFaceRule) faces.push(rule.cssText.replace(/url\("?([^")]+)"?\)/g, (_, url) => `url("${new URL(url, sheet.href ?? location.href)}")`)); } catch { /* A sheet from elsewhere. */ }
  }
  return faces.join("\n");
}

function lookOf(frame: HTMLElement): Look {
  const style = getComputedStyle(frame), root = document.documentElement;
  return { era: root.dataset.era ?? "", dark: root.classList.contains("dark-mode"), vars: Object.fromEntries(VARS.map(name => [name, style.getPropertyValue(name).trim()])), faces: fontFaces() };
}

/** A page of its own in a window. It keeps its own coordinates, so it works on a tilted or curved screen as well. */
function FrameApp({ src, title, skinned = false }: { src: string; title: string; skinned?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let listener: ((look: Look) => void) | null = null;
    if (skinned) (frame as HTMLIFrameElement & { desk?: Desk }).desk = {
      look: () => lookOf(frame),
      changed: next => { listener = next; },
      glass(cards, moved) { if (moved || !glassGuests.list.has(frame)) { glassGuests.list.set(frame, cards); glassGuests.draw?.(); } return !!glassGuests.draw; },
    };
    const skin = new MutationObserver(() => listener?.(lookOf(frame)));
    if (skinned) skin.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-era"] });
    // A press in the frame stays in the frame, but the window has to come to the front and open menus have to close.
    const enter = () => {
      const inside = frame.contentWindow;
      inside?.addEventListener("pointerdown", () => frame.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })), true);
      inside?.addEventListener("keydown", event => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true })); } }, true);
    };
    // While a window is dragged or resized the frame must not take the pointer away.
    const hold = (event: PointerEvent) => { if (event.isTrusted) frame.style.pointerEvents = "none"; }, free = () => { frame.style.pointerEvents = ""; };
    frame.addEventListener("load", enter);
    // The address comes last, so the page finds all of this when it starts.
    frame.src = src;
    window.addEventListener("pointerdown", hold, true); window.addEventListener("pointerup", free, true); window.addEventListener("pointercancel", free, true); window.addEventListener("blur", free);
    return () => {
      skin.disconnect(); frame.removeEventListener("load", enter); glassGuests.list.delete(frame);
      window.removeEventListener("pointerdown", hold, true); window.removeEventListener("pointerup", free, true); window.removeEventListener("pointercancel", free, true); window.removeEventListener("blur", free);
    };
  }, [src, skinned]);
  return <iframe ref={ref} className="app-frame" title={title} allow="camera; autoplay; fullscreen"/>;
}

export const BlogApp = () => <FrameApp src="/debug/blog/index.html" title="Blog" skinned/>;
export const ContinuousApp = () => <FrameApp src="/debug/continuous-ui/index.html" title="Continuous UI, the original"/>;
