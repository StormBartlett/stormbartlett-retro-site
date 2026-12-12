"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { GENERATIONS, stops, type Progress } from "./optimizer";
import styles from "./GeneLab.module.css";

const colors = ["#9af3c3", "#bdabff", "#ffc284"];

export default function GeneLab({ close }: { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [seed, setSeed] = useState(13);
  useEffect(() => {
    const node = modal.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={modal} className={styles.modal} aria-labelledby="lab-title"
    onCancel={close} onKeyDown={event=>event.stopPropagation()}
    onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <section>
      <header>
        <h2 id="lab-title">Gene Lab</h2>
        <button type="button" className={styles.close} aria-label="Close Gene Lab" onClick={close}>×</button>
      </header>
      <p>Visit every dot and return to the start. Three threads race to find the shortest loop by combining routes and testing small changes.</p>
      <Race key={seed} seed={seed} restart={()=>setSeed(value=>value+1)}/>
    </section>
  </dialog>;
}

function Race({ seed, restart }: { seed: number; restart: () => void }) {
  const points = useMemo(()=>stops(seed),[seed]);
  const [running, setRunning] = useState(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.reduceEffects !== "true");
  const [scores, setScores] = useState<Progress[]>([]);
  const [failed, setFailed] = useState(false);
  const workers = useRef<Worker[]>([]);
  const busy = useRef(false);
  const generation = scores[0]?.generation ?? 0;
  const started = generation > 0;
  const done = generation >= GENERATIONS;
  const leader = scores.reduce((best, score, i) => score.distance < scores[best].distance ? i : best, 0);
  const [selected, setSelected] = useState<number | null>(null);
  const view = selected ?? leader;
  const shown = scores[view];

  useEffect(() => {
    const pool: Worker[] = [];
    const stop = () => pool.forEach(worker=>worker.terminate());
    const fail = () => { stop(); setFailed(true); };
    let batch: Progress[] = [];
    busy.current = true;
    try {
      for(let i=0;i<colors.length;i++){
        const worker = new Worker(new URL("./route.worker.ts", import.meta.url), { type: "module" });
        pool.push(worker);
        worker.onerror = fail;
        worker.onmessage = ({data}: MessageEvent<Progress>) => {
          batch[i] = data;
          if (colors.every((_,j)=>batch[j])) {
            busy.current = false;
            setScores(batch);
            batch = [];
            if(data.generation===GENERATIONS) stop();
          }
        };
        worker.postMessage({points,seed: seed*101+i});
      }
    } catch { fail(); }
    workers.current = pool;
    return stop;
  },[points,seed]);

  useEffect(()=>{
    if(!running || done || failed || !started)return;
    // Advance in lockstep, asking for only one generation at a time. Hidden tabs do no work.
    const tick = window.setInterval(()=>{
      if(document.hidden || busy.current)return;
      busy.current=true;
      workers.current.forEach(worker=>worker.postMessage(null));
    },100);
    return ()=>clearInterval(tick);
  },[running,done,failed,started]);

  return <>
    <div className={styles.map}>
      <div><span>{selected===null ? "Best route" : `Thread 0${view+1}`}</span>
        <span>{failed ? "Workers unavailable" : done ? "Complete" : !scores.length ? "Starting…" : running ? "Running" : "Paused"}</span></div>
      <svg viewBox="0 0 530 183" role="img" aria-label={`Route through ${points.length} stops`}>
        {shown && <polygon points={shown.order.map(i=>points[i].x+","+points[i].y).join(" ")}
          fill="none" stroke={colors[view]} strokeWidth="2.2" strokeLinejoin="round"/>}
        {points.map(({x,y},i)=><circle key={i} cx={x} cy={y} r="4.7" stroke="#0a171b" strokeWidth="2" fill="#ebfff6"/>)}
        <circle cx={points[0].x} cy={points[0].y} r="9" fill="none" stroke={colors[view]} strokeWidth="1.6"/>
      </svg>
      <div><span>Generation {generation} / {GENERATIONS}</span><span>{scores.reduce((n,s)=>n+s.tried,0).toLocaleString("en")} routes tested</span></div>
    </div>
    <div className={styles.rows}>
      {colors.map((color,i)=>{
        const score=scores[i];
        return <button key={i} type="button" aria-pressed={selected===i} onClick={()=>setSelected(selected===i?null:i)}
          title="Select a thread to follow it. Select it again to follow the leader.">
          <i style={{background:color}}/>Thread 0{i+1}
          <svg viewBox="0 0 210 22" preserveAspectRatio="none" aria-hidden>
            {score?.order.map((gene,j)=><rect key={j} x={j*10} y={gene%6} height={22-2*(gene%6)} width="7" rx="1" fill={color} opacity={.35+gene/32}/>)}
          </svg>
          <span>{score && i===leader ? "Best" : ""}</span>
          <b>{score ? Math.round(score.distance) + " px" : "—"}</b>
        </button>;
      })}
    </div>
    <footer>
      <button type="button" onClick={restart}>New map</button>
      {!done && !failed && <button type="button" className={styles.primary} onClick={()=>setRunning(!running)}>
        {running ? "Pause" : generation <= 1 ? "Start" : "Resume"}
      </button>}
      {selected!==null && <button type="button" onClick={()=>setSelected(null)}>Follow best</button>}
    </footer>
    {failed && <p role="alert">This browser blocked the worker threads. Enable web workers and try a new map.</p>}
  </>;
}
