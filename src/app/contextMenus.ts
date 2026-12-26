/**
 * Decides when a `contextmenu` event may open one of the desktop's own menus. Browsers send that event for more
 * than a right click: a finger that rests before it drags, Ctrl with a press on a Mac, a right button pressed
 * while the left one still holds something. It also bubbles up from whatever a window has inside it.
 */
type Press = { primary: boolean; x: number; y: number; moved: boolean };
const held = new Map<number, Press>();
/** Windows sends the event just after the button or the finger comes up. */
let released: { press: Press; at: number } | null = null;
const SLACK = 8, JUST_NOW = 100;

function down(event: PointerEvent) {
  // Ctrl and a press is a Mac's own right click.
  held.set(event.pointerId, { primary: event.pointerType !== "touch" && event.button === 0 && !event.ctrlKey, x: event.clientX, y: event.clientY, moved: false });
  released = null;
}
function move(event: PointerEvent) {
  const press = held.get(event.pointerId);
  if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLACK) press.moved = true;
}
function up(event: PointerEvent) {
  const press = held.get(event.pointerId);
  if (press) released = { press, at: performance.now() };
  held.delete(event.pointerId);
}
function forget() { held.clear(); released = null; }

/** Follows every press on the page, before anything on it can stop the event. */
export function watchPresses() {
  const listeners = new AbortController(), options = { capture: true, passive: true, signal: listeners.signal };
  window.addEventListener("pointerdown", down, options); window.addEventListener("pointermove", move, options);
  window.addEventListener("pointerup", up, options); window.addEventListener("pointercancel", up, options);
  window.addEventListener("blur", forget, { signal: listeners.signal });
  return () => { listeners.abort(); forget(); };
}

/** A real right click, the menu key, or one finger that rested without moving. */
export function meantForMenu(): boolean {
  if (held.size > 1) return false;
  const press = held.values().next().value ?? (released && performance.now() - released.at < JUST_NOW ? released.press : null);
  return !press || !press.primary && !press.moved;
}

/** What was pressed: the bare desktop, one of its icons, something with the browser's own menu (a window, a text field), or a control. */
export function menuTarget(target: EventTarget | null): "desktop" | "icon" | "browser" | null {
  if (!(target instanceof Element)) return null;
  if (target.closest(".window,input,textarea")) return "browser";
  if (target.closest(".desktop-icon")) return "icon";
  return target.matches(".desktop,.bend-strips,.bend-strips *") ? "desktop" : null;
}
