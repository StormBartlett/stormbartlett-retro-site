import * as THREE from "three";

/** One local texture for the entire top. Use a fixed seed so grain never shifts on swaps. */
export function workbenchFinish() {
  const canvas = document.createElement("canvas");
  canvas.width = 1920;
  canvas.height = 1120;
  const c = canvas.getContext("2d")!;
  let seed = 202611;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // Long fibres, with the grain sweeping around alternating knots in the veneer.
  const wood = c.createLinearGradient(0, 0, 0, canvas.height);
  wood.addColorStop(0, "#87634a");
  wood.addColorStop(.55, "#a57754");
  wood.addColorStop(1, "#996b4b");
  c.fillStyle = wood;
  c.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 5200; i++) {
    const y = noise() * 1160 - 20;
    const start = noise() * 2500 - 650;
    c.lineWidth = .4 + noise() ** 5 * 3;
    c.strokeStyle = noise() < .55 ? "#27160c" : "#ffd8aa";
    c.globalAlpha = .03 + noise() ** 3 * .19;
    c.beginPath();
    const length = start + noise() * 1150;
    for (let x = start; x < length; x += 18) {
      const skew = Math.sin(x * .007 + Math.sin(y / 70)) * 5 + Math.sin(x * .019 + y * .026) * 2;
      const bend = Math.exp(-(((x - 243) / 165) ** 2 + ((y - 692) / 65) ** 2));
      c.lineTo(x, y + skew + (y - 692) * bend + noise() * .7);
    }
    c.stroke();
  }
  c.globalAlpha = 1;

  // A flush inset keeps the playing surface at exactly the collision plane.
  const mat = new Path2D();
  mat.roundRect(277, 112, 1352, 863, 40);
  c.save();
  c.shadowColor = "#170d08ba";
  c.shadowBlur = 13;
  c.shadowOffsetY = 5;
  c.fillStyle = "#172325";
  c.fill(mat);
  c.restore();
  c.save();
  c.clip(mat);
  const textile = c.createLinearGradient(280, 460, 1580, 900);
  textile.addColorStop(0, "#273437");
  textile.addColorStop(.55, "#243134");
  textile.addColorStop(1, "#1c2b2f");
  c.fillStyle = textile;
  c.fill(mat);
  c.strokeStyle = "#acc3bb";
  c.globalAlpha = .18;
  c.lineWidth = 1.2;
  // Contours around the right edge. Vary the rings like cut lines on a map.
  for (let i = 0; i < 35; i++) {
    c.beginPath();
    for (let y = 80; y < 1030; y += 5) {
      const x = 1410 + i * 15 + 53 * Math.sin(y / 100 + i / 23) + 21 * Math.sin(y / 47 + i / 19) + 7 * Math.cos(y / 26);
      c.lineTo(x, y);
    }
    c.stroke();
  }
  c.globalAlpha = 1;
  c.strokeStyle = "#121b1c";
  c.lineWidth = 7;
  c.stroke(mat);
  c.strokeStyle = "#83918a";
  c.lineWidth = 1.6;
  c.setLineDash([5, 4]);
  c.beginPath();
  c.roundRect(290, 125, 1326, 837, 30);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = "#91a19b";
  for (let i = 0; i <= 70; i++) c.fillRect(320, 260 + i * 8, i % 10 ? 5 : 15, 1.4);
  for (const [i, ink] of ["#a2debe", "#74b6b1", "#e6b376", "#df8063"].entries()) {
    c.fillStyle = ink;
    c.fillRect(322 + 18 * i, 913, 14, 14);
  }
  c.restore();

  const pixels = c.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const thread = (noise() - .5) * 13;
    for (let channel = i; channel < i + 3; channel++) pixels.data[channel] += thread;
  }
  c.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
