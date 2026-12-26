import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canListen, listen, loudness, SILENCE_MS, type Listener } from "./voice";

class Fake {
  static last: Fake; static local = "unavailable";
  static available = async () => Fake.local;
  lang = ""; interimResults = false; continuous = true; processLocally?: boolean; calls: string[] = [];
  onresult: ((event: unknown) => void) | null = null; onerror: ((event: { error: string }) => void) | null = null; onend: (() => void) | null = null;
  constructor() { Fake.last = this; }
  start() { this.calls.push("start"); } stop() { this.calls.push("stop"); this.onend?.(); } abort() { this.calls.push("abort"); }
  say(...parts: string[]) { this.onresult?.({ results: parts.map(transcript => Object.assign([{ transcript }], { isFinal: false })) }); }
}
const track = { stop: vi.fn() };
const ask = vi.fn(async () => ({ getTracks: () => [track] }));
const listener = () => ({ start: vi.fn(), words: vi.fn(), level: vi.fn(), end: vi.fn() }) satisfies Listener;
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
beforeEach(() => { vi.useFakeTimers(); track.stop.mockClear(); ask.mockClear(); Fake.local = "unavailable"; vi.stubGlobal("SpeechRecognition", Fake); vi.stubGlobal("navigator", { userAgent: "Chrome", language: "en-AU", mediaDevices: { getUserMedia: ask } }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("listening", () => {
  it("asks for the microphone only when it is started, and lets go of it at the end", async () => {
    expect(canListen()).toBe(true); expect(ask).not.toHaveBeenCalled();
    const said = listener(); listen(said); expect(ask).toHaveBeenCalledTimes(1); await settle();
    expect(said.start).toHaveBeenCalledWith(false); Fake.last.say("show me", "the projects"); expect(said.words).toHaveBeenLastCalledWith("show me the projects");
    Fake.last.onend?.(); expect(said.end).toHaveBeenCalledWith("heard", "show me the projects"); expect(track.stop).toHaveBeenCalled();
  });
  it("prefers recognition on the device when the browser has it ready", async () => { Fake.local = "available"; const said = listener(); listen(said); await settle(); expect(said.start).toHaveBeenCalledWith(true); expect(Fake.last.processLocally).toBe(true); });
  it("ends by itself after a silence", async () => {
    const said = listener(); listen(said); await settle(); vi.advanceTimersByTime(SILENCE_MS - 1); expect(said.end).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(said.end).toHaveBeenCalledWith("quiet", ""); expect(track.stop).toHaveBeenCalled();
  });
  it("keeps the sentence when it is stopped and forgets it when it is cancelled", async () => {
    const kept = listener(), one = listen(kept); await settle(); Fake.last.say("dark mode"); one.stop(); expect(kept.end).toHaveBeenCalledWith("heard", "dark mode");
    const lost = listener(), two = listen(lost); await settle(); Fake.last.say("dark mode"); two.cancel(); expect(lost.end).toHaveBeenCalledWith("cancelled", ""); expect(Fake.last.calls).toContain("abort");
  });
  it("releases a microphone that arrives after the visitor has let go", async () => { const said = listener(); listen(said).cancel(); await settle(); expect(track.stop).toHaveBeenCalled(); expect(said.start).not.toHaveBeenCalled(); });
  it("tells a refusal from a browser without a service", async () => {
    ask.mockRejectedValueOnce(Object.assign(new Error(), { name: "NotAllowedError" })); const no = listener(); listen(no); await settle(); expect(no.end).toHaveBeenCalledWith("denied", "");
    const broken = listener(); listen(broken); await settle(); Fake.last.onerror?.({ error: "network" }); expect(broken.end).toHaveBeenCalledWith("failed", "");
  });
  it("hears a voice and not the room", () => { expect(loudness(.001)).toBe(0); expect(loudness(.1)).toBeGreaterThan(.6); expect(loudness(1)).toBe(1); });
});
