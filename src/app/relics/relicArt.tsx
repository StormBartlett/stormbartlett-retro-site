import type { CSSProperties } from "react";

/**
 * Pixel art for the collection, one letter per pixel: o outline, a and b main colours, w highlight.
 * An egg without art here gets the plain stone, so other parts of the site can add eggs freely.
 */
const ART: Record<string, { a: string; b: string; rows: string }> = {
  stone: { a: "#a9aca4", b: "#7c8079", rows: "...ooo..../..oaaao.../.oawaaao../.oaaaaabo./oaaabaabbo/oaabaaabbo/oaaaaabbbo/.obbbbbbo./..oooooo.." },
  sword: { a: "#dfe8f2", b: "#3a62b8", rows: "........oo/.......owo/......owao/.....owao./o...owao../bo.owao.../.boaao..../..bbo...../.ooabo..../ooo.ob...." },
  button: { a: "#e24a3b", b: "#8f948c", rows: "........../........../...oooo.../..owwaao../..oaaaao../.oaaaaaao./oooooooooo/obbbbbbbbo/oooooooooo" },
  konami: { a: "#d9d4c4", b: "#c23b33", rows: "........../.oooooooo./oaaaaaaaao/oaoaaaaaao/ooooaabaao/oaoaabaaao/oaaaaaaaao/.oooooooo./.........." },
  runes: { a: "#8f948c", b: "#54d6ff", rows: "..oooooo../.oaaaaaao./.oabaabao./.oabababo./.oabbaabo./.oabaabao./.oaaaaaao./oaaaaaaaao/oooooooooo" },
  worn: { a: "#bff3ff", b: "#7c8cff", rows: "........../ooo....ooo/o..o..o..o/oooooooooo/oaabooaabo/oabbooabbo/oabbooabbo/.oooo.oooo/.........." },
  timetravel: { a: "#dfe3e6", b: "#ff8d3a", rows: "........../...oooo.../..owwoao../.oaaoaaao./oaaaaaaaao/obaaaaaabo/.oo.oo.oo./bb.bb.bb../b..b..b..." },
  fastfetch: { a: "#77e6b0", b: "#24423a", rows: "oooooooooo/obbbbbbbbo/obabaaabbo/obbabbbbbo/obabaaaabo/obbbbbbbbo/oooooooooo/...oooo.../..oooooo.." },
  smi: { a: "#8fd14f", b: "#3a3f47", rows: "........../oooooooooo/obbbbbbbbo/obaabbaabo/oabbaabbao/oabbaabbao/obaabbaabo/oooooooooo/.a.a.a.a.." },
  train: { a: "#c9483a", b: "#f0c45c", rows: "..ww....../.w..w...../..o..oooo./.oo..obbo./ooooooaao./oaaaaaaao./oaaaaaaaoo/.owo.owo.o/..o...o..." },
  cow: { a: "#f4efe4", b: "#e79c9c", rows: "o........o/oo.oooo.oo/.oaaaaaoo./.oaoaaoao./.oaaaaaao./.oobbbboo./..obooboo./..obbbbo../...oooo..." },
  vim: { a: "#4caf50", b: "#dfe9df", rows: "....aa..../...aaaa.../ooooaooooa/.obbaobboa/.obboobbo./aobbobboa./.obbbbooa./..obbooa../...ooaa.../....a....." },
  sandwich: { a: "#e8b96a", b: "#6fbf57", rows: "...oooo.../.ooaaaaoo./oaawaawaao/oaaaaaaaao/bbbbbbbbbb/orrrrrrrro/oyyyyyyyyo/oaaaaaaaao/.oooooooo." },
  saver: { a: "#cfd6ff", b: "#4a5a9a", rows: "......www./........w./..wwww.w../.....w.www/....w...../.owwwwoooo/obbbbbbbbo/obbbbbbbbo/.oooooooo." },
  storm: { a: "#ffd84a", b: "#8294ab", rows: "...oooo.../..obbbbo../.obbbbbbo./obbbbbbbbo/.oooaaooo./...aaa..../..aaaa..../....aa..../...aa...../...a......" },
  hello: { a: "#e8dfc4", b: "#26352c", rows: ".oooooooo./.oaaaaaao./.oabbbbao./.oabwbwao./.oabbbbao./.oawbbwao./.oaawwaao./.oaaaaaao./.oaaaooao./.oooooooo." },
  xyzzy: { a: "#c59bff", b: "#5c3b8c", rows: "....w...../.w..o..w../...oao..../..oaaao.../.oabaabo../.oaaaaao../oabaabaao./ooooooooo./.obbbbbo../..ooooo..." },
  console: { a: "#8bc9ff", b: "#16202c", rows: "oooooooooo/obbbbbbbbo/obabbbabbo/oabbabbabo/oabbabbabo/oabbabbabo/obabbbabbo/obbbbbbbbo/oooooooooo" },
  owl: { a: "#a9835a", b: "#ffd84a", rows: ".o......o./.oo....oo./.oaooooao./.obboobbo./.obooobbo./.oaawwaao./.oaawwaao./.oawaawao./..oaaaao../...o..o..." },
  overclock: { a: "#aab4c0", b: "#ff5a6e", rows: "...oooo.../.ooaaaaoo./.oaaoaaao./oaaoaabaao/oaoobbooao/oaabaaooao/.oaaoaaao./.oaaoaaao./..ooooo..." },
  homelab: { a: "#c7ced8", b: "#5fe08f", rows: "........../oooooooooo/oaaaaaaaao/oabaaaooao/oaaaaaaaao/oooooooooo/...o..o.../..oo..oo../.........." },
  tempest: { a: "#f6f1e6", b: "#7f5438", rows: "..w..w..../...w..w.../........../oooooooo../obbbbbboo./oaaabaao.o/oaabaaao.o/oaaabaaoo./.oooooo.../oooooooo.." },
  refill: { a: "#8c3a4a", b: "#5a3420", rows: ".......ooo/......oaao/.....oaao./......oo../..b...b.../oooooooo../obbbbbboo./oawaaaao.o/oawaaaaoo./.oooooo..." },
};
const INK: Record<string, string> = { o: "#1b1a22", w: "#ffffff", r: "#d6574a", y: "#ffd36b" };

export function RelicArt({ id, found, size = 48, style }: { id: string; found: boolean; size?: number; style?: CSSProperties }) {
  const { a, b, rows } = ART[id] ?? ART.stone;
  const cells: { x: number; y: number; width: number; fill: string }[] = [];
  rows.split("/").forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const pixel = row[x];
      let end = x + 1;
      // Locked relics are one flat shape, so a whole run of pixels is one rectangle.
      while (end < row.length && (found ? row[end] === pixel : (row[end] === ".") === (pixel === "."))) end++;
      if (pixel !== ".") cells.push({ x, y, width: end - x, fill: found ? pixel === "a" ? a : pixel === "b" ? b : INK[pixel] : "currentColor" });
      x = end;
    }
  });
  return <svg width={size} height={size} viewBox="0 0 10 10" shapeRendering="crispEdges" aria-hidden="true" style={style}>
    {cells.map(cell => <rect key={`${cell.x}-${cell.y}`} {...cell} height={1.02}/>)}
  </svg>;
}
