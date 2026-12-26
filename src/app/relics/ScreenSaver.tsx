import { useEffect, useRef } from "react";
import { useEra } from "../eras";
import type { HardwareId } from "../hardwareProfiles";

type Paint = (ctx: CanvasRenderingContext2D, time: number, kind: number) => void;

/** A pair of flapping wings behind whatever is flying. */
function wings(ctx: CanvasRenderingContext2D, time: number, fill: string, line: string) {
  const flap = Math.sin(time * 9);
  ctx.fillStyle = fill; ctx.strokeStyle = line; ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(side * 24, -10); ctx.scale(side, 1); ctx.rotate(-.5 - flap * .5);
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(12, -20, 40, -18);
    ctx.quadraticCurveTo(34, -9, 37, -6); ctx.quadraticCurveTo(28, -2, 30, 2); ctx.quadraticCurveTo(20, 4, 20, 8); ctx.quadraticCurveTo(10, 12, 0, 8);
    ctx.fill(); ctx.stroke(); ctx.restore();
  }
}

/** What each generation dreams about, drawn around the origin in a box about 80 px wide. */
const DREAMS: Record<HardwareId, Paint> = {
  classic(ctx, time, kind) {
    ctx.strokeStyle = "#000"; ctx.lineWidth = 2;
    if (kind % 3 === 2) {
      ctx.fillStyle = "#fff"; ctx.fillRect(-24, -24, 48, 48); ctx.strokeRect(-24, -24, 48, 48);
      ctx.strokeRect(-13, -24, 24, 16); ctx.fillStyle = "#000"; ctx.fillRect(1, -21, 6, 10); ctx.strokeRect(-17, 1, 34, 23);
      ctx.fillRect(-11, 8, 22, 2); ctx.fillRect(-11, 14, 16, 2);
      return;
    }
    wings(ctx, time, "#fff", "#000");
    ctx.fillStyle = "#fff"; ctx.fillRect(-24, -30, 48, 60); ctx.strokeRect(-24, -30, 48, 60); ctx.strokeRect(-17, -23, 34, 27);
    ctx.fillStyle = "#000"; ctx.fillRect(-8, -16, 2, 7); ctx.fillRect(6, -16, 2, 7); ctx.fillRect(-1, -14, 2, 8); ctx.fillRect(-7, -3, 14, 2); ctx.fillRect(-9, -5, 2, 2); ctx.fillRect(7, -5, 2, 2); ctx.fillRect(2, 14, 14, 3);
  },
  laptop(ctx, time, kind) {
    if (kind % 3 !== 0) {
      const r = 22 + kind % 5 * 4, hue = [208, 208, 335, 95, 32][kind % 5], gel = ctx.createRadialGradient(0, r * .5, 2, 0, 0, r);
      gel.addColorStop(0, `hsla(${hue},100%,84%,.95)`); gel.addColorStop(.7, `hsla(${hue},85%,52%,.9)`); gel.addColorStop(1, `hsla(${hue},90%,32%,.95)`);
      ctx.fillStyle = gel; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      const shine = ctx.createLinearGradient(0, -r, 0, 0); shine.addColorStop(0, "#ffffffee"); shine.addColorStop(1, "#ffffff10");
      ctx.fillStyle = shine; ctx.beginPath(); ctx.ellipse(0, -r * .48, r * .68, r * .42, 0, 0, 7); ctx.fill();
      return;
    }
    wings(ctx, time, "#eef4fb", "#8c9bac");
    ctx.fillStyle = "#d7dde4"; ctx.beginPath(); ctx.roundRect(-32, -26, 64, 42, 4); ctx.fill();
    const sky = ctx.createLinearGradient(0, -22, 0, 12); sky.addColorStop(0, "#2b6bd1"); sky.addColorStop(1, "#a9d9ff"); ctx.fillStyle = sky; ctx.fillRect(-28, -22, 56, 34);
    ctx.fillStyle = "#b9c1ca"; ctx.beginPath(); ctx.moveTo(-32, 16); ctx.lineTo(32, 16); ctx.lineTo(41, 27); ctx.lineTo(-41, 27); ctx.fill();
  },
  rgb(ctx, time, kind) {
    const hue = (time * 60 + kind * 70) % 360;
    wings(ctx, time, `hsla(${hue},90%,62%,.35)`, `hsl(${hue},95%,68%)`);
    ctx.fillStyle = "#1a1e26"; ctx.strokeStyle = `hsl(${hue},95%,62%)`; ctx.lineWidth = 2.5; ctx.shadowColor = `hsl(${hue},95%,60%)`; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.roundRect(-46, -19, 92, 38, 6); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#c9a24d"; ctx.fillRect(-24, 20, 40, 5);
    for (const x of [-28, 0, 28]) {
      ctx.fillStyle = "#0b0d12"; ctx.beginPath(); ctx.arc(x, 0, 13, 0, 7); ctx.fill();
      ctx.strokeStyle = "#8b95a6"; ctx.lineWidth = 3; ctx.beginPath();
      for (let b = 0; b < 5; b++) { const a = time * 11 + b * Math.PI * .4; ctx.moveTo(x + Math.cos(a) * 3, Math.sin(a) * 3); ctx.lineTo(x + Math.cos(a + .5) * 11, Math.sin(a + .5) * 11); }
      ctx.stroke();
    }
  },
  spatial(ctx, time, kind) {
    if (kind % 3 !== 0) {
      ctx.save(); ctx.transform(1, .12 * Math.sin(time + kind), 0, 1, 0, 0);
      ctx.fillStyle = "rgba(120,190,235,.2)"; ctx.strokeStyle = "rgba(205,240,255,.8)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(-46, -30, 92, 60, 12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(225,246,255,.75)"; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.roundRect(-34, -17 + i * 13, [50, 66, 34][i], 5, 2.5); ctx.fill(); }
      ctx.restore(); return;
    }
    wings(ctx, time, "rgba(190,235,255,.28)", "rgba(205,240,255,.9)");
    const lens = ctx.createLinearGradient(-40, -14, 40, 18); lens.addColorStop(0, "#5fe9ffb0"); lens.addColorStop(.5, "#8c9bffb0"); lens.addColorStop(1, "#ff9be0b0");
    ctx.fillStyle = lens; ctx.strokeStyle = "#1c2a3a"; ctx.lineWidth = 5;
    for (const x of [-22, 22]) { ctx.beginPath(); ctx.roundRect(x - 18, -13, 36, 28, [10, 10, 15, 15]); ctx.fill(); ctx.stroke(); }
    ctx.strokeStyle = "#d3b27c"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-5, -5); ctx.quadraticCurveTo(0, -10, 5, -5); ctx.stroke();
  },
};

/** Flying hardware for a desk nobody is using. Any movement ends it (EasterEggs), and clicks pass through. */
export default function ScreenSaver() {
  const era = useEra(), ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!, ctx = canvas.getContext("2d");
    if (!ctx) return;
    let frame = 0, last = 0, w = 0, h = 0;
    const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); addEventListener("resize", size);
    // Far ones are smaller, slower and drawn first.
    const fliers = Array.from({ length: Math.round(Math.min(26, 9 + w * h / 90_000)) }, (_, i) => ({ kind: i, depth: .45 + i / 26 * .75, lane: Math.random(), phase: Math.random(), beat: Math.random() * 9 })).sort((a, b) => a.depth - b.depth);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 31) return;
      last = now;
      const time = now / 1000, span = w + h + 260;
      ctx.clearRect(0, 0, w, h);
      for (const flier of fliers) {
        const along = (flier.phase + time * .034 * flier.depth) % 1 * span, lane = flier.lane * span;
        ctx.save();
        ctx.translate(w + 130 - along + lane - span * .45, along * .62 - 130 - (lane - span * .45) * .1);
        ctx.scale(flier.depth, flier.depth); ctx.globalAlpha = .35 + .65 * Math.min(1, flier.depth);
        DREAMS[era](ctx, time + flier.beat, flier.kind);
        ctx.restore();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); removeEventListener("resize", size); };
  }, [era]);
  return <canvas ref={ref} aria-hidden="true" data-effect="saver" style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 10045, pointerEvents: "none", background: "#04060bf2" }}/>;
}
