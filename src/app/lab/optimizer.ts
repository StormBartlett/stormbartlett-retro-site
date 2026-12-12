/** A chromosome is a permutation of stop indices. Shorter loops are fitter. */
export type Stop = { x: number; y: number };
export type Trial = { order: number[]; distance: number };
export type Progress = Trial & { generation: number; tried: number };
export const GENERATIONS = 120;
const SIZE = 32;

function randomSource(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function stops(seed: number): Stop[] {
  const random = randomSource(seed);
  const points: Stop[] = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 7; x++) {
    points.push({ x: 28 + x * 72 + random() * 42, y: 16 + y * 58 + random() * 35 });
  }
  return points;
}

export function search(points: Stop[], seed: number) {
  const random = randomSource(seed);
  const count = points.length;
  const costs = points.map(a => points.map(b => Math.hypot(a.x - b.x, a.y - b.y)));
  let tried = 0, generation = 0;
  const score = (order: number[]) => {
    tried++;
    const distance = order.reduce((sum, stop, i) => sum + costs[stop][order[(i + 1) % count]], 0);
    return { order, distance };
  };
  const rank = (a: Trial, b: Trial) => a.distance - b.distance;
  const pick = (end: number) => Math.floor(random() * end);
  let pool = Array.from({ length: SIZE }, () => {
    const order = points.map((_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = pick(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    return score(order);
  }).sort(rank);
  return () => {
    const next = pool.slice(0, 3);
    while (next.length < SIZE) {
      const a = pool[pick(10)].order, b = pool[pick(10)].order;
      // Keep a contiguous run of A. Fill empty slots in the order B visits them.
      const start = pick(count - 2), run = a.slice(start, start + 2 + pick(count - start - 1));
      const order = b.filter(stop => !run.includes(stop));
      order.splice(start, 0, ...run);
      // A reversal can remove a crossing without changing any of the stops.
      if (random() < .78) {
        let i = pick(count - 1), j = i + 1 + pick(count - i - 1);
        while (i < j) {
          [order[i], order[j]] = [order[j], order[i]];
          i++; j--;
        }
      }
      next.push(score(order));
    }
    pool = next.sort(rank);
    return { ...pool[0], generation: ++generation, tried };
  };
}
