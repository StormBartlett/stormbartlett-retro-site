import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "../eras/motion";

const LIFE = 5600;
/** Strikes: when, how bright, and where across the screen. Two soft ones, well under flicker limits. */
const STRIKES = [{ at: 850, light: .3, x: .3 }, { at: 2900, light: .2, x: .72 }];

/** A forked bolt from the top of the screen, as polylines. */
function bolt(x: number, height: number, random: () => number) {
  const lines: [number, number][][] = [];
  const branch = (px: number, py: number, end: number, lean: number, depth: number) => {
    const line: [number, number][] = [[px, py]];
    while (py < end) {
      px += (random() - .5) * 74 + lean; py += 16 + random() * 34; line.push([px, py]);
      if (depth < 2 && random() < .16) branch(px, py, Math.min(end, py + height * (.12 + random() * .2)), (random() < .5 ? -1 : 1) * (14 + random() * 16), depth + 1);
    }
    lines.push(line);
  };
  branch(x, -10, height * .74, 0, 0);
  return lines;
}

/** Someone said his name. A few seconds of weather over the whole site, never in the way. */
export default function Weather({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null), done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext("2d"), calm = prefersReducedMotion();
    const w = canvas.width = innerWidth, h = canvas.height = innerHeight, start = performance.now();
    const bolts = STRIKES.map(strike => bolt(strike.x * w, h, Math.random));
    const drops = Array.from({ length: calm ? 0 : Math.min(260, w / 5) }, () => ({ x: Math.random() * w * 1.2, y: Math.random() * h, speed: 1.1 + Math.random() * .9, length: 14 + Math.random() * 26 }));
    let frame = 0;
    const draw = (now: number) => {
      const age = now - start;
      if (age >= LIFE || !ctx) { done.current(); return; }
      const cover = Math.min(1, age / 500, (LIFE - age) / 900);
      ctx.clearRect(0, 0, w, h);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, `rgba(6,12,26,${.72 * cover})`); sky.addColorStop(1, `rgba(10,20,36,${.3 * cover})`);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = `rgba(178,214,240,${.42 * cover})`; ctx.lineWidth = 1.2; ctx.beginPath();
      for (const drop of drops) {
        const y = (drop.y + age * drop.speed) % (h + 40) - 20, x = drop.x - y * .16;
        ctx.moveTo(x, y); ctx.lineTo(x - drop.length * .16, y + drop.length);
      }
      ctx.stroke();
      STRIKES.forEach((strike, i) => {
        const t = (age - strike.at) / (calm ? 2200 : 620);
        if (t < 0 || t > 1) return;
        const glow = calm ? Math.sin(Math.PI * t) : (1 - t) ** 2;
        if (!calm) { ctx.fillStyle = `rgba(206,226,255,${strike.light * glow})`; ctx.fillRect(0, 0, w, h); }
        ctx.lineJoin = "round"; ctx.shadowColor = "#7fc4ff"; ctx.shadowBlur = 26;
        bolts[i].forEach((line, k, all) => {
          ctx.strokeStyle = `rgba(238,247,255,${glow})`; ctx.lineWidth = k === all.length - 1 ? 3.6 : 1.5;
          ctx.beginPath(); line.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.stroke();
        });
        ctx.shadowBlur = 0;
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} aria-hidden="true" data-effect="storm" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 10040, pointerEvents: "none" }}/>;
}
