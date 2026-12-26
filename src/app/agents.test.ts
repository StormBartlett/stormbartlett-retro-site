import { describe, expect, it } from "vitest";
import { ago, BOTS, firstFeed, latest, pause, report, turn, type BotId } from "./agents";

const NOW = Date.UTC(2029, 0, 1, 12);

describe("the bots", () => {
  it("write short lines, each of them once", () => {
    const lines = BOTS.flatMap(bot => bot.updates); expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) { expect(line.length, line).toBeLessThanOrEqual(54); expect(line, line).toMatch(/[.(]$/); }
  });
  it("have a past when the visitor arrives, newest first, and nothing from the future", () => {
    for (const posts of Object.values(firstFeed(NOW))) { expect(posts).toHaveLength(4); posts.forEach((post, i) => expect(post.at).toBeLessThan(i ? posts[i - 1].at : NOW)); }
  });
  it("report one new thing at a time and never say the same thing twice in one history", () => {
    let feed = firstFeed(NOW);
    for (let i = 1; i <= 30; i++) {
      const before = feed; feed = report(feed, "patch", NOW + i * 9000);
      expect(feed.patch[0].line).not.toBe(before.patch[0].line); expect(feed.lumen).toBe(before.lumen); expect(latest(feed).id).toBe("patch");
      expect(new Set(feed.patch.map(post => post.line)).size).toBe(feed.patch.length);
    }
    expect(feed.patch).toHaveLength(BOTS[0].updates.length);
  });
  it("say when it was in words", () => {
    expect([0, 59e3, 60e3, 3.5 * 36e5, 30 * 36e5, 4 * 864e5].map(past => ago(NOW - past, NOW))).toEqual(["now", "now", "1 min", "3 h", "yesterday", "4 days"]);
  });
  it("take turns, without the same bot twice in a row, 7 to 11 seconds apart", () => {
    const seen = new Set<BotId>();
    for (let i = 0; i < 40; i++) { seen.add(turn(i)); expect(turn(i)).not.toBe(turn(i + 1)); expect(pause(i)).toBeGreaterThanOrEqual(7000); expect(pause(i)).toBeLessThanOrEqual(11_000); }
    expect(seen.size).toBe(BOTS.length);
  });
});
