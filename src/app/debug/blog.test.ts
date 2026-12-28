import { describe, expect, it } from "vitest";
// The page is plain modules in public/, so the test reads it as it is served.
import { createGraphData, parts, SPACE, WORLD_H, WORLD_W } from "../../../public/debug/blog/data.js";
import { ENTRIES } from "../../../public/debug/blog/posts.js";

type Node = { id: string; x: number; y: number };
const graph = createGraphData() as unknown as { nodes: Node[]; edges: [string, string, string, number, string][]; neighbors: Map<string, Set<string>> };

describe("blog test posts", () => {
  it("links only to entries that exist", () => {
    const ids = new Set(ENTRIES.map(entry => entry.id));
    expect(ids.size).toBe(ENTRIES.length);
    for (const entry of ENTRIES) for (const text of entry.body) {
      expect(text.replace(/\[\[[a-z0-9]+(\|[^\]]+)?\]\]/g, ""), entry.id).not.toMatch(/\[\[|\]\]/);
      for (const part of parts(text)) if (typeof part !== "string") expect(ids.has(part.id), `${entry.id} -> ${part.id}`).toBe(true);
    }
  });
  it("draws one line for each mention, with its sentence", () => {
    expect(new Set(graph.edges.map(([a, b]) => `${a}>${b}`)).size).toBe(graph.edges.length);
    for (const [from, to, , , sentence] of graph.edges) { expect(from).not.toBe(to); expect(sentence).toMatch(/^[A-Z0-9“].*[.?!]$/); expect(sentence).not.toContain("[["); }
    for (const node of graph.nodes) expect(graph.neighbors.get(node.id)!.size, node.id).toBeGreaterThan(0);
  });
  it("keeps every name on the map and off the others", () => {
    const [w, h] = SPACE.tag;
    graph.nodes.forEach((a, i) => {
      expect(a.x >= w / 2 - 1 && a.x <= WORLD_W - w / 2 + 1 && a.y >= h / 2 - 1 && a.y <= WORLD_H - h / 2 + 1, a.id).toBe(true);
      for (const b of graph.nodes.slice(0, i)) expect(Math.abs(a.x - b.x) >= w || Math.abs(a.y - b.y) >= h, `${a.id} on ${b.id}`).toBe(true);
    });
  });
});
