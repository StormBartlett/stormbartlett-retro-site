/**
 * Keys pressed on the models: the keyboards on the desk and the one built into the laptop. They type into
 * whatever a visitor would expect: the field with the focus, or the front window's own field.
 */
type Field = HTMLInputElement | HTMLTextAreaElement;
const isField = (node: unknown): node is Field => (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement && !/^(checkbox|radio|button|submit|range|color|file)$/.test(node.type)) && !node.readOnly && !node.disabled;
const FIELDS = "input,textarea,[contenteditable=true]";
const isRich = (node: Element | null): node is HTMLElement => !!node && node.getAttribute("contenteditable") === "true";
const usable = (node: Element | null) => isField(node) || isRich(node);

let last: Element | null = null;
/** Pressing a key on a model takes the focus away from the page, so the last field is remembered. */
export function rememberField(event: Event) {
  const field = (event.target as Element | null)?.closest?.(FIELDS) ?? null;
  if (usable(field)) last = field;
}

/** The search box while it is open, then the focus, then the front window's field. Never one in a window behind. */
function target(): Element | null {
  const search = document.querySelector(".launcher-backdrop");
  if (search) return search.querySelector("input");
  const focus = document.activeElement?.closest(FIELDS) ?? null;
  if (usable(focus)) return focus;
  const front = document.querySelector(".window[data-front]");
  if (!front) return null;
  return last?.isConnected && front.contains(last) && usable(last) ? last : [...front.querySelectorAll(FIELDS)].find(usable) ?? null;
}

const press = (node: Element, key: string) => {
  const down = node.dispatchEvent(new KeyboardEvent("keydown", { key, code: key.length > 1 ? key : "", bubbles: true, cancelable: true }));
  node.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  return down;
};

function edit(field: Field, key: string) {
  const start = field.selectionStart ?? field.value.length, end = field.selectionEnd ?? start, back = key === "Backspace";
  const from = back && start === end ? Math.max(0, start - 1) : start, text = back ? "" : key === "Enter" ? "\n" : key;
  // Through the native setter, so that React sees the change.
  Object.getOwnPropertyDescriptor(field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")?.set?.call(field, field.value.slice(0, from) + text + field.value.slice(end));
  field.dispatchEvent(new Event("input", { bubbles: true }));
  try { field.setSelectionRange(from + text.length, from + text.length); } catch {}
}

/** Types one key. False when nothing on the screen takes it: the caller may then start a search with it. */
export function typeHardwareKey(key: string): boolean {
  // Held keys mean nothing on their own, and a finger holds only one key of a model at a time.
  if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(key)) return true;
  const node = target();
  if (!node) {
    if (key.length === 1) return false;
    press(document.activeElement ?? document.body, key);
    return true;
  }
  if (document.activeElement !== node) (node as HTMLElement).focus({ preventScroll: true });
  if (!press(node, key)) return true;
  if (isField(node)) {
    if (key.length === 1 || key === "Backspace" || key === "Enter" && node instanceof HTMLTextAreaElement) edit(node, key);
    else if (key === "Enter") node.form?.requestSubmit();
  } else if (key.length === 1) document.execCommand("insertText", false, key);
  else if (key === "Backspace") document.execCommand("delete");
  else if (key === "Enter") document.execCommand("insertParagraph");
  return true;
}
