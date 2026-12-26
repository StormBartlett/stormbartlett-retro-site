/**
 * The four bots beside the panel. Each has one job, and reports it as a dev team would: what it did, and
 * what came of it. The updates are written, not live, and the panel says so. No clock and no DOM here.
 */
export type BotId = "patch" | "lumen" | "grain" | "memo";
export type Bot = { id: BotId; name: string; job: string; /** Silhouette and first colour of its face (botFaces.ts). */ shape: number; hue: number; updates: readonly string[] };

/** Each line has to make sense by itself, be believable, and fit two short lines of the panel. The first four are already in the past. */
export const BOTS: readonly Bot[] = [
  { id: "patch", name: "Patch", job: "Releases", shape: 0, hue: .52, updates: [
    "Released new build. Apple took 30% of my tokens\u00a0:(",
    "All tests passed. Merged to main.",
    "Removed 14 unused packages. The app starts faster.",
    "Rolled back a release. It leaked memory.",
    "Fixed the login bug. It was a time zone.",
    "Security patch is live. Nobody had to restart.",
    "Opened a pull request. Waiting for a human.",
    "Released on a Friday. Watching the logs.",
  ] },
  { id: "lumen", name: "Lumen", job: "Design", shape: 1, hue: .78, updates: [
    "Added voice control. Removed half the buttons.",
    "Fixed the contrast on 3 screens.",
    "Dark mode now follows the light in the room.",
    "Tested the new menu with 5 people. They found it.",
    "Made the text larger. It reads better on glasses.",
    "New icons are in. They stay sharp at every size.",
    "Cut the sign-up form from 6 fields to 1.",
    "Added keyboard control to every menu.",
  ] },
  { id: "grain", name: "Grain", job: "Graphics", shape: 2, hue: .08, updates: [
    "Moved the physics to the GPU. It runs 8 times faster.",
    "Simulated 10 million grains at 120 fps.",
    "Fixed water that leaked through walls.",
    "Lava now cools into stone.",
    "Rewrote the slow shader. Frames are 3 ms faster.",
    "Trained overnight on 8 GPUs. The new model is ready.",
    "Ported the renderer to Rust. It uses half the memory.",
    "Glass now bends the light behind it.",
  ] },
  { id: "memo", name: "Memo", job: "Research", shape: 3, hue: .36, updates: [
    "Tested 5 models. The smallest one won.",
    "Read 214 pull requests. Wrote one page.",
    "Caught a wrong answer before it shipped.",
    "Indexed the new docs. Search takes 20 ms.",
    "Same score with half the tokens. Switched models.",
    "Memory was full. Kept the important parts.",
    "Wrote 30 new evals. We failed 4. Good to know.",
    "Summarised a one hour meeting in 3 lines.",
  ] },
];
export type Post = { line: string; /** Milliseconds of the page's clock. */ at: number };
export type Feed = Record<BotId, readonly Post[]>;

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR, PAST = 4;
/** How long before the visit each bot's first four updates came, newest first. */
const BEFORE = [2 * MINUTE, 3 * HOUR, DAY + 2 * HOUR, 4 * DAY];

/** What the bots had done before the visitor came: newest first, no two bots at the same moment. */
export const firstFeed = (now: number) => Object.fromEntries(BOTS.map((bot, i) =>
  [bot.id, BEFORE.map((before, k) => ({ line: bot.updates[k], at: now - before * (1 + i * .8) }))])) as unknown as Feed;

/** One bot reports something new. When it has said everything, its oldest news comes round again, and is in its history only once. */
export function report(feed: Feed, id: BotId, now: number): Feed {
  const { updates } = BOTS.find(bot => bot.id === id)!, posts = feed[id];
  const line = updates.slice(PAST).find(one => !posts.some(post => post.line === one)) ?? posts[posts.length - 1].line;
  return { ...feed, [id]: [{ line, at: now }, ...posts.filter(post => post.line !== line)] };
}

/** The bot whose news is the freshest. */
export const latest = (feed: Feed) => BOTS.reduce((a, b) => feed[b.id][0].at > feed[a.id][0].at ? b : a);

export function ago(at: number, now: number) {
  const past = now - at;
  return past < MINUTE ? "now" : past < HOUR ? `${Math.floor(past / MINUTE)} min` : past < DAY ? `${Math.floor(past / HOUR)} h` : past < 2 * DAY ? "yesterday" : `${Math.floor(past / DAY)} days`;
}

/** Whose turn it is: never the same bot twice in a row, and no order that a visitor would notice. */
const TURNS: readonly BotId[] = ["lumen", "patch", "memo", "grain", "patch", "lumen", "grain", "memo"];
export const turn = (step: number) => TURNS[step % TURNS.length];
/** 7 to 11 seconds: long enough to read the last one. */
export const pause = (step: number) => 7000 + step * 1700 % 4001;
