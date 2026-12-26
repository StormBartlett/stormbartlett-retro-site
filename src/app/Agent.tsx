import * as React from "react";
import { advance, AGENTS, answered, firstRows, pause, refresh, type AgentId, type Row, type Site } from "./agents";
import { airDesk } from "./airDesk";
import { answer, GREETING, suggest, type Act, type Answer } from "./answers";
import { deskStatus } from "./deskStatus";
import { egg, EGG_IDS, foundEggs } from "./eggs";
import { isDark, setDark } from "./eras/theme";
import { toggleWorn } from "./glasses";
import { openDesktopApp, TIDY_WINDOWS_EVENT, tidyWindows } from "./openDesktopApp";
import { travelTo } from "./travel";
import styles from "./Agent.module.css";

const started = Date.now(), opened = new Set<string>();
/** Kept between two wearings, so taking the glasses off does not start every job again. */
let rows: Row[] | null = null, step = AGENTS.indexOf("windows"), tidied = "", said: Answer = GREETING;
const key = (windows: Site["windows"]) => windows.map(win => win.id).sort().join();
const live = () => Array.from(document.querySelectorAll<HTMLElement>(".storm-desktop:not([data-ghost]) .window[data-app]:not([data-min])"));

function look(): Site {
  const windows = live(), title = (win: HTMLElement | undefined) => win?.querySelector(".title")?.textContent?.trim() ?? "";
  windows.forEach(win => opened.add(win.dataset.app!));
  const list = windows.map(win => ({ id: win.dataset.app!, title: title(win) })), found = foundEggs();
  return {
    windows: list, tidied: key(list) === tidied, front: title(windows.find(win => win.hasAttribute("data-front"))) || null,
    found: found.length, total: EGG_IDS.length, hints: EGG_IDS.filter(id => !found.includes(id)).map(id => ({ id, hint: egg(id).hint })), minutes: Math.floor((Date.now() - started) / 60_000),
    time: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    cup: deskStatus.cup, opened: [...opened],
  };
}
const tidy = () => { airDesk.tidy(); tidied = key(look().windows); };

const HANDS: { [K in Act["do"]]: (act: Extract<Act, { do: K }>) => void } = {
  open: act => openDesktopApp(act.app),
  close: () => live().forEach(win => win.querySelector<HTMLElement>(".btn-close")?.click()),
  arrange: tidyWindows,
  theme: act => setDark("spatial", act.dark),
  coffee: () => window.dispatchEvent(new Event("storm-coffee")),
  travel: act => travelTo(act.to),
  takeOff: toggleWorn,
};
const keep = (next: Answer) => said = next;
const hold = (node: HTMLElement | null) => airDesk.agent(node);
const beadRefs = Object.fromEntries(AGENTS.map(id => [id, (node: HTMLElement | null) => airDesk.bead(id, node)])) as Record<AgentId, (node: HTMLElement | null) => void>;
/** A figure is shown for a while, then the cord goes back to its knot. */
const FIGURE_MS = 9000;

/**
 * The agent as DOM: what it says, the field to ask it, and the four workers on its cord. Its body is the
 * cord itself, which airDesk.ts draws and moves. Lives only while the glasses are on: one timer, one
 * worker at a time, and none while the tab is hidden.
 */
export default function Agent({ worn }: { worn: boolean }) {
  const [list, setList] = React.useState(() => rows ??= firstRows(look())), [now, setNow] = React.useState(said), [speaking, setSpeaking] = React.useState<AgentId>("windows"), [asked, setAsked] = React.useState<readonly string[]>([]);
  const field = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { list.forEach(row => airDesk.send(row.id, row.at)); }, [list]);
  React.useEffect(() => {
    airDesk.tie(now.figure);
    if (now.figure === "knot") return;
    const timer = setTimeout(() => airDesk.tie("knot"), FIGURE_MS);
    return () => clearTimeout(timer);
  }, [now]);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, later: ReturnType<typeof setTimeout> | undefined;
    const update = (next: Row[]) => { if (next.some((row, i) => row !== rows![i])) setList(rows = next); };
    const wait = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => { const id = AGENTS[step % AGENTS.length]; update(advance(rows!, id, look())); setSpeaking(id); step++; wait(); }, pause(step));
    };
    // The desktop draws its change first.
    const changed = () => { clearTimeout(later); later = setTimeout(() => update(refresh(rows!, "windows", look())), 400); };
    const focus = (event: Event) => { if ((event as CustomEvent<{ id: string | null }>).detail?.id) airDesk.focus(); changed(); };
    wait();
    document.addEventListener("visibilitychange", wait); window.addEventListener("storm-app-focus", focus); window.addEventListener("click", changed); window.addEventListener(TIDY_WINDOWS_EVENT, tidy);
    return () => { clearTimeout(timer); clearTimeout(later); document.removeEventListener("visibilitychange", wait); window.removeEventListener("storm-app-focus", focus); window.removeEventListener("click", changed); window.removeEventListener(TIDY_WINDOWS_EVENT, tidy); };
  }, []);

  const ask = (question: string) => {
    const next = answer(question, { ...look(), dark: isDark() }), typing = document.activeElement === field.current;
    for (const act of next.acts) (HANDS[act.do] as (act: Act) => void)(act);
    setNow(keep(next)); setAsked(list => [...list, question].slice(-5));
    if (!field.current) return;
    field.current.value = "";
    // An editor takes the keyboard when it opens. Give it back, so that the next question can follow; a game keeps it.
    if (next.play) field.current.blur(); else if (typing) setTimeout(() => field.current?.focus({ preventScroll: true }), 60);
  };
  const agree = (row: Row) => {
    const site = look();
    if (row.ask!.act === "tidy") tidyWindows(); else openDesktopApp(row.ask!.app);
    setList(rows = answered(rows!, row.id, site));
  };
  const escape = (event: React.KeyboardEvent) => {
    // The first Escape is for the question, the next one takes the glasses off.
    if (event.key !== "Escape") return;
    event.preventDefault(); event.stopPropagation();
    if (field.current!.value) field.current!.value = ""; else { field.current!.blur(); setNow(keep(GREETING)); setAsked([]); }
  };
  return <>
    <section ref={hold} className={styles.agent} aria-label="Agent" inert={!worn}>
      <div className={styles.answer} role="status" data-long={now.say.length > 90 || undefined}><p key={now.say}>{now.say}</p>{now.links && <p>{now.links.map(link => <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>)}</p>}</div>
      <ul className={styles.suggest} aria-label="Suggestions">{suggest(asked).map(line => <li key={line}><button type="button" onClick={() => ask(line)}>{line}</button></li>)}</ul>
      <form className={styles.field} onSubmit={event => { event.preventDefault(); ask(field.current!.value); }}>
        <input ref={field} type="text" aria-label="Ask the agent" placeholder="Your question" autoComplete="off" enterKeyHint="send" maxLength={160} onKeyDown={escape}/>
        <button type="submit" aria-label="Ask"><svg viewBox="0 0 24 24" aria-hidden><path d="M19 5v6a4 4 0 0 1-4 4H5M9.500 10.500 5 15l4.500 4.500"/></svg></button>
      </form>
    </section>
    <ul className={styles.workers} aria-label="What the agent is doing" inert={!worn}>{list.map(row => <li key={row.id} ref={beadRefs[row.id]} className={styles.bead} data-state={row.state} data-open={row.id === speaking || undefined}>
      <button type="button" className={styles.dot} aria-label={`${row.name}: ${row.line}`} onClick={() => openDesktopApp(row.app)}/>
      <div className={styles.note}><b>{row.name}</b><span key={row.line}>{row.line}</span>{row.ask && <button type="button" onClick={() => agree(row)}>{row.ask.label}</button>}</div>
    </li>)}</ul>
  </>;
}
