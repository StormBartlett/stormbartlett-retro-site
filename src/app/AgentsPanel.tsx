import * as React from "react";
import { advance, AGENTS, answered, firstRows, pause, refresh, type Row, type Site } from "./agents";
import { deskStatus } from "./deskStatus";
import { egg, EGG_IDS, foundEggs } from "./eggs";
import { glassesOverlay } from "./glasses";
import { openDesktopApp, tidyWindows } from "./openDesktopApp";
import styles from "./AgentsPanel.module.css";

const started = Date.now(), opened = new Set<string>();
/** Kept between two wearings, so taking the glasses off does not start every job again. */
let rows: Row[] | null = null, step = AGENTS.indexOf("windows"), tidied = "";
const key = (windows: Site["windows"]) => windows.map(win => win.id).sort().join();

function look(): Site {
  const windows = Array.from(document.querySelectorAll<HTMLElement>(".storm-desktop .window[data-app]:not([data-min])"));
  const title = (win: HTMLElement | undefined) => win?.querySelector(".title")?.textContent?.trim() ?? "";
  windows.forEach(win => opened.add(win.dataset.app!));
  const list = windows.map(win => ({ id: win.dataset.app!, title: title(win) }));
  return {
    windows: list, tidied: key(list) === tidied, front: title(windows.find(win => win.hasAttribute("data-front"))) || null,
    found: foundEggs().length, total: EGG_IDS.length, hints: EGG_IDS.filter(id => !foundEggs().includes(id)).map(id => egg(id).hint), minutes: Math.floor((Date.now() - started) / 60_000),
    time: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    cup: deskStatus.cup, opened: [...opened],
  };
}

const pin = (node: HTMLElement | null) => { glassesOverlay.agents = node; if (node) glassesOverlay.place(); };

/** Lives only while the glasses are on, and rests while the tab is hidden: one timer, one row at a time. */
export default function AgentsPanel() {
  const [list, setList] = React.useState(() => rows ??= firstRows(look()));
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, later: ReturnType<typeof setTimeout> | undefined;
    const update = (next: Row[]) => { if (next.some((row, i) => row !== rows![i])) setList(rows = next); };
    const wait = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => { update(advance(rows!, AGENTS[step % AGENTS.length], look())); step++; wait(); }, pause(step));
    };
    // The desktop draws its change first.
    const changed = () => { clearTimeout(later); later = setTimeout(() => update(refresh(rows!, "windows", look())), 400); };
    wait();
    document.addEventListener("visibilitychange", wait); window.addEventListener("storm-app-focus", changed); window.addEventListener("click", changed);
    return () => { clearTimeout(timer); clearTimeout(later); document.removeEventListener("visibilitychange", wait); window.removeEventListener("storm-app-focus", changed); window.removeEventListener("click", changed); };
  }, []);
  const agree = (row: Row) => {
    const site = look();
    if (row.ask!.act === "tidy") { tidyWindows(); tidied = key(site.windows); } else openDesktopApp(row.ask!.app);
    setList(rows = answered(rows!, row.id, site));
  };
  return <section ref={pin} className={styles.panel} aria-label="Agents">
    <h2>Agents</h2>
    <ul>{list.map(row => <li key={row.id}>
      <button type="button" className={styles.row} onClick={() => openDesktopApp(row.app)}>
        <span className={styles.name}><i data-state={row.state} aria-hidden/>{row.name}<em>{row.state}</em></span>
        <span key={row.line} className={styles.line}>{row.line}</span>
      </button>
      {row.ask && <button type="button" className={styles.ask} onClick={() => agree(row)}>{row.ask.label}</button>}
    </li>)}</ul>
  </section>;
}
