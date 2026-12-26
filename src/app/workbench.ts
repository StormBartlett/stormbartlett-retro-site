import * as THREE from "three";

/** One local texture for the entire top. Use a fixed seed so grain never shifts on swaps. */
export function workbenchFinish(oak: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1120;
  const c = canvas.getContext("2d")!;
  let seed = 202611;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // Use a single photographed board run across the top, with no repeated knots.
  c.drawImage(oak, 0, 0, canvas.width, canvas.height);

  // A flush inset keeps the playing surface at exactly the collision plane.
  const mat = new Path2D();
  mat.roundRect(462, 196, 876, 790, 36);
  c.save();
  c.shadowColor = "#170d08ba";
  c.shadowBlur = 13;
  c.shadowOffsetY = 5;
  c.fillStyle = "#090b10";
  c.fill(mat);
  c.restore();
  c.save();
  c.clip(mat);
  const textile = c.createLinearGradient(280, 460, 1580, 900);
  textile.addColorStop(0, "#111519");
  textile.addColorStop(.55, "#0d1116");
  textile.addColorStop(1, "#090d11");
  c.fillStyle = textile;
  c.fill(mat);
  c.strokeStyle = "#879993";
  c.globalAlpha = .18;
  c.lineWidth = 1.2;
  // Contours around the right edge. Vary the rings like cut lines on a map.
  for (let i = 0; i < 35; i++) {
    c.beginPath();
    for (let y = 80; y < 1030; y += 5) {
      const x = 1112 + i * 13 + 53 * Math.sin(y / 100 + i / 23) + 21 * Math.sin(y / 47 + i / 19) + 7 * Math.cos(y / 26);
      c.lineTo(x, y);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
  c.strokeStyle = "#070a0b";
  c.lineWidth = 7;
  c.stroke(mat);
  c.strokeStyle = "#50605c";
  c.lineWidth = 1.6;
  c.setLineDash([5, 4]);
  c.beginPath();
  c.roundRect(474, 208, 852, 766, 27);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = "#91a19b";
  for (let i = 0; i <= 70; i++) c.fillRect(496, 300 + i * 8, i % 10 ? 5 : 15, 1.4);
  for (const [i, ink] of ["#a2debe", "#74b6b1", "#e6b376", "#df8063"].entries()) {
    c.fillStyle = ink;
    c.fillRect(498 + 18 * i, 926, 14, 14);
  }
  c.restore();

  // A tile of grain over everything. Two million pixels one by one held up the first frame.
  const tile = document.createElement("canvas");
  tile.width = tile.height = 256;
  const t = tile.getContext("2d")!, grain = t.createImageData(256, 256);
  for (let i = 0; i < grain.data.length; i += 4) {
    const thread = (noise() - .5) * 13;
    // Oak and textile are both dark: black needs more cover than white to move them as far.
    grain.data.fill(thread > 0 ? 255 : 0, i, i + 3);
    grain.data[i + 3] = thread > 0 ? thread * 1.2 : thread * -5;
  }
  t.putImageData(grain, 0, 0);
  c.fillStyle = c.createPattern(tile, "repeat")!;
  c.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
