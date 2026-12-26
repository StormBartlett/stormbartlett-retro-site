/**
 * One spoken sentence, with the browser's own speech recognition. The microphone is asked for only
 * inside listen(), which only a press on the button calls, and is released as soon as it ends.
 */
type Result = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<Result> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type RecognitionType = { new(): Recognition; available?(options: { langs: string[]; processLocally: boolean }): Promise<string> };

/** `quiet`: nothing was said. `denied`: no permission. `failed`: the browser has the interface, but no service or microphone behind it. */
export type Outcome = "heard" | "quiet" | "denied" | "failed" | "cancelled";
export type Listener = {
  /** Listening has started. `local`: the words are worked out on this device. */ start(local: boolean): void;
  words(text: string): void; /** Loudness of the microphone, 0 to 1. */ level(value: number): void;
  end(outcome: Outcome, text: string): void;
};
export type Listening = { /** Finish the sentence that was heard so far. */ stop(): void; /** Forget it. */ cancel(): void };

const recognition = () => typeof window === "undefined" ? undefined : (window as unknown as { SpeechRecognition?: RecognitionType; webkitSpeechRecognition?: RecognitionType }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: RecognitionType }).webkitSpeechRecognition;
export const canListen = () => !!recognition();
/** Safari gives the microphone to one user at a time, so there it belongs to the recognition alone. */
const sharesMicrophone = () => !!navigator.mediaDevices?.getUserMedia && !(/Safari/.test(navigator.userAgent) && !/Chrom|Edg|Android/.test(navigator.userAgent));

/** How long it waits for a first or a next word. */
export const SILENCE_MS = 7000;
/** Loudness as the ear takes it: room noise is nothing, a normal voice is most of the way up. */
export const loudness = (rms: number) => Math.min(1, Math.max(0, (20 * Math.log10(Math.max(rms, 1e-5)) + 50) / 38));

/** Follows the loudness of a stream until the returned function is called. */
function meter(stream: MediaStream, level: (value: number) => void) {
  const context = new AudioContext(), analyser = context.createAnalyser(), samples = new Float32Array(analyser.fftSize = 512);
  context.createMediaStreamSource(stream).connect(analyser);
  let frame = 0, now = 0;
  const read = () => {
    analyser.getFloatTimeDomainData(samples);
    const value = loudness(Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length));
    // Up at once, down slowly, as a liquid would.
    now += (value - now) * (value > now ? .5 : .12); level(now); frame = requestAnimationFrame(read);
  };
  read();
  return () => { cancelAnimationFrame(frame); level(0); void context.close().catch(() => {}); };
}

export function listen(listener: Listener): Listening {
  const Recogniser = recognition()!, lang = /^en\b/.test(navigator.language) ? navigator.language : "en-US";
  const heard = new Recogniser();
  let text = "", over = false, started = false, stream: MediaStream | undefined, quieten = () => {}, silence: ReturnType<typeof setTimeout> | undefined;
  const end = (outcome: Outcome) => {
    if (over) return;
    over = true; clearTimeout(silence); quieten(); stream?.getTracks().forEach(track => track.stop());
    heard.onresult = heard.onerror = heard.onend = null;
    if (outcome !== "heard" && started) heard.abort();
    listener.end(outcome, outcome === "heard" ? text : "");
  };
  const finish = () => end(text ? "heard" : "quiet");
  const wait = () => { clearTimeout(silence); silence = setTimeout(stop, SILENCE_MS); };
  function stop() {
    if (over) return;
    // Give the browser a moment to settle the last word; it answers with `onend`.
    if (started) { heard.stop(); clearTimeout(silence); silence = setTimeout(finish, 1200); } else finish();
  }
  heard.lang = lang; heard.interimResults = true; heard.continuous = false; heard.maxAlternatives = 1;
  heard.onresult = ({ results }) => { text = Array.from(results, result => result[0].transcript).join(" ").replace(/\s+/g, " ").trim(); listener.words(text); wait(); };
  heard.onerror = ({ error }) => { if (error === "no-speech") finish(); else end(error === "not-allowed" || error === "service-not-allowed" ? "denied" : error === "aborted" ? "cancelled" : "failed"); };
  heard.onend = finish;
  const begin = (local: boolean) => {
    if (over) return;
    if (local) heard.processLocally = true;
    try { heard.start(); started = true; } catch { end("failed"); return; }
    listener.start(local); wait();
  };
  /** Recognition on the device itself, but only where its language is already there: nothing is downloaded. */
  const onDevice = async () => { try { return await Recogniser.available?.({ langs: [lang], processLocally: true }) === "available"; } catch { return false; } };
  if (!sharesMicrophone()) begin(false);
  else void (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (error) { end((error as Error).name === "NotAllowedError" ? "denied" : "failed"); return; }
    if (over) { stream.getTracks().forEach(track => track.stop()); return; }
    try { quieten = meter(stream, listener.level); } catch {}
    begin(await onDevice());
  })();
  return { stop, cancel: () => end("cancelled") };
}
