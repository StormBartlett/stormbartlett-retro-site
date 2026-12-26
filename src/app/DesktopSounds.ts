import { ERA_EVENT, type EraChange } from "./eras";
import type { HardwareId } from "./hardwareProfiles";

/** One note: [wave, start Hz, end Hz, seconds, volume, delay]. */
type Note = [OscillatorType, number, number, number, number, number?];

/** What a press sounds like in each generation: a one-bit beeper, a wet pop, a key switch, a breath. */
const CLICKS: Record<HardwareId, Note[]> = {
  classic: [["square", 880, 880, .03, .012]],
  laptop: [["sine", 420, 980, .06, .03], ["sine", 1600, 1200, .03, .008, .03]],
  rgb: [["triangle", 2100, 260, .018, .03], ["square", 190, 120, .02, .008, .012]],
  spatial: [["sine", 660, 664, .22, .014], ["sine", 990, 994, .26, .008, .03]],
};
/** What a generation sounds like as it arrives. */
const ARRIVALS: Record<HardwareId, Note[]> = {
  classic: [["square", 660, 660, .09, .014], ["square", 880, 880, .16, .014, .1]],
  laptop: [["sine", 185, 185, .9, .03], ["sine", 277, 277, .9, .022], ["sine", 370, 370, 1, .02], ["sine", 554, 554, 1, .012]],
  rgb: [["sawtooth", 55, 220, .5, .012], ["triangle", 880, 1760, .12, .016, .42]],
  spatial: [["sine", 440, 440, 1.1, .014], ["sine", 660, 660, 1.1, .012, .14], ["sine", 990, 990, 1.2, .008, .28]],
};

/** Quiet, gesture-started interface feedback. Opt-in in Control Panel. */
export function installDesktopSounds() {
  let audio: AudioContext | null = null;
  let last = 0;
  const allowed = () => document.documentElement.dataset.desktopSound === "on" && !document.hidden;
  const play = (notes: Note[]) => {
    try {
      const context = audio ??= new AudioContext();
      if(context.state === "suspended") void context.resume().catch(() => {});
      for (const [wave, from, to, seconds, volume, delay = 0] of notes) {
        const tone = context.createOscillator(), gain = context.createGain(), start = context.currentTime + delay;
        tone.type = wave; tone.frequency.setValueAtTime(from, start);
        tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(.0005, start + seconds);
        tone.connect(gain); gain.connect(context.destination);
        tone.onended = () => { tone.disconnect(); gain.disconnect(); };
        tone.start(start); tone.stop(start + seconds + .01);
      }
    } catch { /* A browser may decline audio. The desktop still works. */ }
  };
  const click = (event: MouseEvent) => {
    if (!allowed()) return;
    const target = event.target as HTMLElement;
    if (!target.closest("button") || target.closest(".app-sound-lab")) return;
    const now = performance.now();
    if (now - last < 70) return;
    last = now;
    play(CLICKS[(document.documentElement.dataset.era ?? "classic") as HardwareId] ?? CLICKS.classic);
  };
  const arrive = (event: Event) => {
    const { to, duration } = (event as CustomEvent<EraChange>).detail;
    if (allowed() && duration) play(ARRIVALS[to].map(([wave, from, end, seconds, volume, delay = 0]) => [wave, from, end, seconds, volume, delay + duration / 1000 * .55]));
  };
  document.addEventListener("click", click);
  window.addEventListener(ERA_EVENT, arrive);
  return () => { document.removeEventListener("click", click); window.removeEventListener(ERA_EVENT, arrive); if(audio) void audio.close().catch(() => {}); };
}
