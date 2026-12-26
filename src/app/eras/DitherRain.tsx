"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./motion";

/** Screen pixels per dither dot: chunky enough to read as a 1984 bitmap at arm's length. */
const DOT = 3;
const FRAME_MS = 1000 / 14;
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
const INK = [13, 14, 13], PAPER = [92, 91, 82];

/**
 * The approved rain, seen through a one-bit display: falling columns are only brightness, and an
 * ordered dither decides which dots are lit. The pool of light behind the Mac is dithered too.
 */
export default function DitherRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, context = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !context) return;
    let cols = 0, rows = 0, image: ImageData | null = null, light = new Float32Array(0), drops: { y: number; speed: number; length: number }[] = [];
    const CELL = 4; // dots per rain column
    const layout = () => {
      cols = Math.ceil(window.innerWidth / DOT); rows = Math.ceil(window.innerHeight / DOT);
      canvas.width = cols; canvas.height = rows; image = context.createImageData(cols, rows);
      light = new Float32Array(cols * rows);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const dx = (x / cols - .5) / .62, dy = (y / rows - .52) / .58;
        light[y * cols + x] = Math.max(0, .5 * (1 - Math.sqrt(dx * dx + dy * dy)));
      }
      drops = Array.from({ length: Math.ceil(cols / CELL) }, (_, i) => drops[i] ?? { y: Math.random() * rows * 1.6 - rows * .3, speed: .35 + Math.random() * .8, length: 18 + Math.random() * 46 });
    };
    const draw = (steps: number) => {
      if (!image) return;
      const data = image.data;
      for (const drop of drops) {
        drop.y += drop.speed * steps;
        if (drop.y - drop.length > rows) { drop.y = -Math.random() * rows * .5; drop.speed = .35 + Math.random() * .8; }
      }
      for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
        const drop = drops[(x / CELL) | 0], behind = drop.y - y;
        // One dot of gutter between columns; the head is solid and the tail thins out.
        const rain = x % CELL === CELL - 1 || behind < 0 || behind > drop.length ? 0 : behind < 3 ? .85 : .42 * (1 - behind / drop.length);
        const lit = light[i] + rain * (1 - light[i]) > (BAYER[(y & 7) * 8 + (x & 7)] + .5) / 64 ? PAPER : INK, at = i * 4;
        data[at] = lit[0]; data[at + 1] = lit[1]; data[at + 2] = lit[2]; data[at + 3] = 255;
      }
      context.putImageData(image, 0, 0);
    };
    layout(); draw(0);
    const relayout = () => { layout(); draw(0); };
    window.addEventListener("resize", relayout);
    let timer = 0;
    if (!prefersReducedMotion()) timer = window.setInterval(() => { if (!document.hidden) draw(1); }, FRAME_MS);
    return () => { window.clearInterval(timer); window.removeEventListener("resize", relayout); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="backdrop-dither" />;
}
