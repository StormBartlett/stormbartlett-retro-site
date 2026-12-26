import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { STONE_TOP } from "./peripheralGeometry";

/**
 * The stone sits in a low sundial. The sword is the gnomon and the four generations are its hours,
 * cut into the front of the ring where the visitor can read them.
 */
export const DIAL_RADIUS = .46;
export const DIAL_TOP = .02;
/** Angle of generation I to IV from the front of the stone, in radians. */
export const dialAngle = (index: number) => (index - 1.5) * .6;

/** Repeatable, so the stone looks the same on every visit. */
export function seeded(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Roman numerals as cut strokes [x, height, lean], lying flat with their feet towards the visitor. */
const NUMERALS: [number, number, number][][] = [
  [[0, 1, 0]],
  [[-.013, 1, 0], [.013, 1, 0]],
  [[-.026, 1, 0], [0, 1, 0], [.026, 1, 0]],
  [[-.031, 1, 0], [.002, 1.04, .3], [.026, 1.04, -.3]],
];
export function numeralGeometry(index: number) {
  const strokes = NUMERALS[index].map(([x, height, lean]) => new THREE.BoxGeometry(.0115, .068 * height, .006).rotateZ(lean).translate(x, 0, 0));
  for (const end of [-1, 1]) strokes.push(new THREE.BoxGeometry([.03, .054, .08, .084][index], .006, .006).translate(0, end * .036, 0));
  return mergeGeometries(strokes)!.rotateX(-Math.PI / 2).translate(0, DIAL_TOP, .39).rotateY(dialAngle(index));
}

/** A bronze pointer that slides round the rim, drawn at angle 0. */
export function pointerGeometry() {
  const shape = new THREE.Shape(); shape.moveTo(0, .024); shape.lineTo(.017, -.008); shape.lineTo(0, -.002); shape.lineTo(-.017, -.008); shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: .008, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, DIAL_TOP - .002, .449);
}

function grain(ctx: CanvasRenderingContext2D, size: number, random: () => number, count: number) {
  for (let i = 0; i < count; i++) {
    const shade = random() < .5 ? "20,24,22" : "255,252,240", r = .5 + random() ** 4 * size * .035;
    ctx.fillStyle = `rgba(${shade},${.03 + random() * .09})`; ctx.beginPath(); ctx.ellipse(random() * size, random() * size, r, r * (.4 + random() * .6), random() * 3, 0, 7); ctx.fill();
  }
}
function texture(size: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  draw(canvas.getContext("2d", { willReadFrequently: true })!);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
/** Weathered grain with a few hairline cracks and some old moss, multiplied over the hewn faces. */
export function stoneTexture() {
  return texture(256, ctx => {
    const random = seeded(77);
    ctx.fillStyle = "#e9e8e0"; ctx.fillRect(0, 0, 256, 256); grain(ctx, 256, random, 1500);
    for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(74,104,58,${random() * .16})`; ctx.beginPath(); ctx.arc(60 + (random() - .5) * 90, 190 + (random() - .5) * 90, 2 + random() * 8, 0, 7); ctx.fill(); }
    ctx.strokeStyle = "rgba(16,20,20,.5)"; ctx.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) { let x = random() * 256, y = random() * 256; ctx.beginPath(); ctx.moveTo(x, y); for (let j = 0; j < 7; j++) ctx.lineTo(x += (random() - .4) * 24, y += random() * 17); ctx.stroke(); }
  });
}
/** The dial's face: two cut rings, minute marks all the way round, and a darker channel for the hours. */
export function dialTexture() {
  return texture(512, ctx => {
    const random = seeded(4), c = 256;
    ctx.fillStyle = "#878a84"; ctx.fillRect(0, 0, 512, 512); grain(ctx, 512, random, 2600);
    const ring = (r: number, width: number, color: string) => { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.arc(c, c, r, 0, 7); ctx.stroke(); };
    ring(217, 54, "rgba(22,28,30,.42)"); ring(245, 3, "#23282a"); ring(247.5, 2, "#c4c5bb"); ring(188, 3, "#23282a"); ring(190.5, 2, "#c4c5bb");
    for (let i = 0; i < 96; i++) {
      const a = i / 96 * Math.PI * 2, major = i % 8 === 0;
      ctx.strokeStyle = major ? "#c9a24d" : "rgba(214,216,204,.55)"; ctx.lineWidth = major ? 4 : 1.6;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * 233, c + Math.sin(a) * 233); ctx.lineTo(c + Math.cos(a) * (major ? 222 : 227), c + Math.sin(a) * (major ? 222 : 227)); ctx.stroke();
    }
  });
}

/** Where the light breaks through when the blade moves: jagged lines from the slot, over the rim and down the faces. */
export function crackGeometry() {
  const random = seeded(1998), parts: THREE.BufferGeometry[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  const segment = (width: number) => {
    const length = a.distanceTo(b), bar = new THREE.BoxGeometry(width, .003, length);
    bar.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize())); bar.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); parts.push(bar);
  };
  for (let i = 0; i < 9; i++) {
    let angle = i / 9 * Math.PI * 2 + random() * .4, radius = .03;
    a.set(Math.sin(angle) * radius, STONE_TOP + .001, Math.cos(angle) * radius);
    for (let step = 0; step < 4; step++) {
      angle += (random() - .5) * .5; radius += .045 + random() * .012;
      b.set(Math.sin(angle) * radius, STONE_TOP + .001, Math.cos(angle) * radius); segment(.0075 - step * .0013); a.copy(b);
    }
  }
  return mergeGeometries(parts)!;
}

/** How much each numeral glows: the current one fully, the ones behind it as embers. `charge` lights them all in turn. */
export function numeralGlow(index: number, current: number, charge: number) {
  const rest = index === current ? 1.25 : index < current ? .34 : .03;
  return Math.max(rest, Math.min(1, Math.max(0, charge * 4 - index)) * 1.8);
}
