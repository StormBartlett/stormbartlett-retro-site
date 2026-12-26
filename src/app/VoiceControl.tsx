import * as React from "react";
import { answer, EXAMPLES, type Act, type Answer } from "./answers";
import { isDark, setDark } from "./eras/theme";
import { toggleWorn } from "./glasses";
import { openDesktopApp, tidyWindows } from "./openDesktopApp";
import { liveWindows, lookAround } from "./siteState";
import { travelTo } from "./travel";
import { canListen, listen, type Listening, type Outcome } from "./voice";
import "./VoiceControl.css";

/** Held this long, the button is a talk button: letting go ends the sentence. A shorter press is a click. */
const HOLD_MS = 280;
const NOTES: Partial<Record<Outcome, string>> = {
  quiet: "Nothing was heard. Try again, or type it.",
  denied: "The microphone is blocked for this page. You can type instead.",
  failed: "Speech recognition does not work in this browser. You can type instead.",
};
const HOW = "Your browser turns speech into text, some browsers with an online service.", HERE = "Your browser turns speech into text on this device.";

/**
 * The voice control: a round button at the end of the bar, and the pane that grows out of it. The one
 * field in the pane shows spoken words while they arrive and takes typed ones at any time.
 */
export default function VoiceControl({ model, onLevel, onToggleView }: { model: boolean; onLevel: (level: number) => void; onToggleView: () => void }) {
  const [open, setOpen] = React.useState(false), [phase, setPhase] = React.useState<"off" | "asking" | "on">("off"), listening = phase !== "off", [words, setWords] = React.useState(""), [local, setLocal] = React.useState(false);
  const [said, setSaid] = React.useState<{ asked: string; reply: Answer } | null>(null), [note, setNote] = React.useState("");
  const talk = React.useRef<Listening | null>(null), hold = React.useRef<{ timer: number; held: boolean } | null>(null), box = React.useRef<HTMLDivElement>(null), field = React.useRef<HTMLInputElement>(null), mic = React.useRef<HTMLButtonElement>(null);
  const hears = React.useMemo(() => canListen(), []);

  const act = (acts: readonly Act[]) => {
    for (const one of acts) switch (one.do) {
      case "open": openDesktopApp(one.app); break;
      case "close": liveWindows().filter(win => !one.app || win.dataset.app === one.app).forEach(win => win.querySelector<HTMLElement>(".btn-close")?.click()); break;
      case "arrange": tidyWindows(); break;
      case "theme": setDark("spatial", one.dark); break;
      case "coffee": window.dispatchEvent(new Event("storm-coffee")); break;
      case "travel": travelTo(one.to); break;
      case "takeOff": toggleWorn(); break;
      case "view": onToggleView(); break;
    }
  };
  const ask = (line: string) => {
    if (!line.trim()) return;
    const reply = answer(line, { ...lookAround(), dark: isDark(), desk: model });
    setSaid({ asked: line, reply }); setWords(""); setNote(""); act(reply.acts);
  };
  const start = () => {
    if (talk.current) return;
    setOpen(true); setSaid(null); setWords(""); setNote("");
    if (!canListen()) { field.current?.focus(); return; }
    setPhase("asking");
    talk.current = listen({
      start: onDevice => { setPhase("on"); setLocal(onDevice); }, words: setWords, level: onLevel,
      end: (outcome, line) => {
        talk.current = null; setPhase("off"); onLevel(0);
        if (outcome === "heard") ask(line); else if (outcome !== "cancelled") { setWords(""); setNote(NOTES[outcome] ?? ""); field.current?.focus({ preventScroll: true }); }
      },
    });
  };
  const close = React.useCallback(() => { talk.current?.cancel(); setOpen(false); }, []);

  React.useEffect(() => () => talk.current?.cancel(), []);
  React.useEffect(() => { if (open && !canListen()) field.current?.focus({ preventScroll: true }); }, [open]);
  React.useEffect(() => {
    if (!open) return;
    // First in line for Escape: it ends the listening or closes the pane, and does not take off the glasses.
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      if (talk.current) talk.current.cancel(); else { const back = box.current?.contains(document.activeElement); close(); if (back) mic.current?.focus(); }
    };
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) close(); };
    window.addEventListener("keydown", key, true); window.addEventListener("pointerdown", away, true);
    return () => { window.removeEventListener("keydown", key, true); window.removeEventListener("pointerdown", away, true); };
  }, [open, close]);

  const press = (event: React.PointerEvent) => {
    if (event.button !== 0 || talk.current || !hears) return;
    const now: { timer: number; held: boolean } = hold.current = { timer: window.setTimeout(() => { now.held = true; start(); }, HOLD_MS), held: false };
    const release = () => { clearTimeout(now.timer); if (now.held) { talk.current?.stop(); setTimeout(() => { hold.current = null; }); } window.removeEventListener("pointerup", release); window.removeEventListener("pointercancel", release); };
    window.addEventListener("pointerup", release); window.addEventListener("pointercancel", release);
  };
  const click = () => {
    if (hold.current?.held) return;
    if (talk.current) talk.current.stop(); else if (open && !hears) close(); else start();
  };
  const reply = said?.reply;
  return <div ref={box} className="voice" data-listening={phase === "on" || undefined}>
    {open && <section className="voice-pane" aria-label="Voice control">
      <div className="voice-said" aria-live="polite">{said && <><p className="voice-asked">{said.asked}</p><p>{reply!.say}</p>
        {reply!.links && <nav>{reply!.links.map(link => <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="era-button">{link.label}</a>)}</nav>}</>}</div>
      {!said && !listening && <ul className="voice-examples">{EXAMPLES.map(line => <li key={line}><button type="button" onClick={() => ask(line)}>{line}</button></li>)}</ul>}
      <form onSubmit={event => { event.preventDefault(); ask(words); }}>
        <input ref={field} value={words} onChange={event => { talk.current?.cancel(); setWords(event.target.value); }} aria-label="Ask about Storm, or say what to open" placeholder={phase === "on" ? "Listening…" : phase === "asking" ? "Waiting for the microphone" : said ? "Ask something else" : "Ask, or name something to open"} autoComplete="off" enterKeyHint="go" spellCheck={false}/>
        <button type="submit" aria-label="Go" disabled={!words.trim() || listening}><i data-icon="go" aria-hidden="true"/></button>
      </form>
      {(note || listening) && <p className="voice-note" role={note ? "status" : undefined}>{note || (local ? HERE : HOW)}</p>}
    </section>}
    <button ref={mic} type="button" className="voice-mic" aria-expanded={open} aria-pressed={listening} aria-label={!hears ? "Ask or open something" : listening ? "Stop listening" : "Speak"} title={!hears ? "Ask or open something" : listening ? "Stop listening" : "Speak: click, or hold while you talk"} onPointerDown={press} onClick={click}>
      <i data-icon={hears ? "mic" : "text"} aria-hidden="true"/>
    </button>
  </div>;
}
