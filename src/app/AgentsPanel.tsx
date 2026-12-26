import * as React from "react";
import { ago, BOTS, firstFeed, latest, pause, report, turn, type Bot, type BotId, type Feed } from "./agents";
import { showFace } from "./botFaces";
import { glassesOverlay } from "./glasses";
import styles from "./AgentsPanel.module.css";

/** Kept between two wearings, so taking the glasses off does not start the day again. */
let feed: Feed | null = null, step = 0;

const pin = (node: HTMLElement | null) => { glassesOverlay.agents = node; if (node) glassesOverlay.place(); glassesOverlay.changed?.(); };

function Face({ bot, news }: { bot: Bot; /** Changes with every update. */ news: number }) {
  const canvas = React.useRef<HTMLCanvasElement>(null), face = React.useRef<ReturnType<typeof showFace> | null>(null), seen = React.useRef(news);
  React.useEffect(() => { const shown = face.current = showFace(canvas.current!, bot.shape, bot.hue); return () => shown.release(); }, [bot]);
  React.useEffect(() => { if (seen.current !== news) { seen.current = news; face.current?.hop(); } }, [news]);
  return <canvas ref={canvas} className={styles.face} aria-hidden/>;
}

/** Four bots with their last update; a click on one opens everything it did. One timer, and none while the tab is hidden. */
export default function AgentsPanel() {
  const [list, setList] = React.useState(() => feed ??= firstFeed(Date.now())), [now, setNow] = React.useState(() => Date.now()), [open, setOpen] = React.useState<BotId | null>(null);
  const rows = React.useRef(new Map<BotId, HTMLButtonElement>()), back = React.useRef<HTMLButtonElement>(null), left = React.useRef<BotId | null>(null);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(() => { const at = Date.now(); setList(feed = report(feed!, turn(step++), at)); setNow(at); wait(); }, pause(step));
    };
    wait(); document.addEventListener("visibilitychange", wait);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", wait); };
  }, []);
  // The keyboard goes along: into the history, and back to the bot it came from.
  React.useEffect(() => { if (open) { left.current = open; back.current?.focus({ preventScroll: true }); } else if (left.current) { rows.current.get(left.current)?.focus({ preventScroll: true }); left.current = null; } }, [open]);
  React.useEffect(() => {
    if (!open) return;
    // First in line for Escape: it closes the history and leaves the glasses on.
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(null); } };
    window.addEventListener("keydown", key, true); return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  const bot = BOTS.find(one => one.id === open), fresh = latest(list);
  return <section ref={pin} data-pane className={styles.panel} aria-label={bot ? `${bot.name}'s history` : "Agents"}>
    {bot ? <div key={bot.id} className={styles.history}>
      <header>
        <button ref={back} type="button" className={styles.back} aria-label="Back to all agents" onClick={() => setOpen(null)}><svg viewBox="0 0 16 16" aria-hidden><path d="M10 3 5 8l5 5"/></svg></button>
        <Face bot={bot} news={list[bot.id][0].at}/>
        <p><strong>{bot.name}</strong><span>{bot.job}</span></p>
      </header>
      <ol tabIndex={0} aria-label="Updates, newest first">{list[bot.id].map(post => <li key={post.line}><time>{ago(post.at, now)}</time>{post.line}</li>)}
        <li className={styles.note}>A demo: Storm wrote these updates.</li></ol>
    </div> : <>
      <h2>Agents</h2>
      <ul>{BOTS.map(one => { const post = list[one.id][0]; return <li key={one.id}>
        <button ref={node => { if (node) rows.current.set(one.id, node); else rows.current.delete(one.id); }} type="button" className={styles.row} data-fresh={one === fresh || undefined} onClick={() => setOpen(one.id)}>
          <Face bot={one} news={post.at}/>
          <span className={styles.name}>{one.name}<em>{ago(post.at, now)}</em></span>
          <span key={post.line} className={styles.line}>{post.line}</span>
        </button>
      </li>; })}</ul>
    </>}
  </section>;
}
