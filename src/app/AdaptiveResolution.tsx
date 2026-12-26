import * as React from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";

/** Pixel ratios to fall back through while the camera moves. Text on the live screen is DOM, so it stays sharp at every one. */
const STEPS = [2, 1.5, 1.25, 1];
const SAMPLES = 24;
/** Under about 38 frames a second an orbit visibly judders; over about 70 there is room to spare. */
const SLOW_MS = 26, FAST_MS = 14;
/** Without a camera change for this long, the picture is still. */
const STILL_MS = 140;
/** A computer that has just arrived may still be settling: its frames say nothing about the machine. */
const SETTLE_MS = 1200;
/** About one device pixel of movement, as a part of the distance. */
const STEP = 4e-4;

/** The ratio for the next stretch of an orbit, from a run of consecutive frames. */
export function movingResolution(frames: readonly number[], ratio: number, full: number) {
  if (frames.length < SAMPLES) return ratio;
  const middle = [...frames].sort((a, b) => a - b)[frames.length >> 1], steps = STEPS.filter(step => step <= full);
  if (middle > SLOW_MS) return steps.find(step => step < ratio - .01) ?? ratio;
  if (middle < FAST_MS) return steps.findLast(step => step > ratio + .01) ?? ratio;
  return ratio;
}

/**
 * Draws fewer pixels while an orbit cannot keep up, and always the full picture once the camera rests.
 * Only frames of an orbit count: fans and steam deliberately run slower. Mounted between switches, so
 * loading and changing computer never count either.
 */
export function AdaptiveResolution() {
  const get = useThree(state => state.get);
  const run = React.useRef({ frames: [] as number[], from: new Vector3(), last: 0, ratio: 0, full: 0, since: 0 });
  const still = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const sharpen = React.useCallback(() => {
    clearTimeout(still.current);
    const { viewport, setDpr } = get(), { full } = run.current;
    run.current.frames.length = 0; run.current.last = 0;
    // One slow spell must not stick: the next orbit tries a step sharper than this one ended.
    run.current.ratio = STEPS.findLast(step => step > run.current.ratio + .01 && step <= full) ?? full;
    if (full && viewport.dpr !== full) setDpr(full);
  }, [get]);
  React.useEffect(() => {
    const state = run.current;
    state.since = performance.now(); state.full = state.ratio = Math.min(2, Math.max(1, window.devicePixelRatio));
    return sharpen;
  }, [sharpen]);
  useFrame(({ camera }) => {
    const now = performance.now(), state = run.current, { frames, last } = state;
    // The end of an orbit eases out for seconds in steps nobody can see: under a pixel a frame is standing still.
    const moved = camera.position.distanceTo(state.from) > camera.position.length() * STEP;
    state.from.copy(camera.position); state.last = moved ? now : 0;
    if (!moved || now - state.since < SETTLE_MS) return;
    clearTimeout(still.current); still.current = setTimeout(sharpen, STILL_MS);
    if (last && now - last <= 250) frames.push(now - last);
    if (frames.length >= SAMPLES) { state.ratio = movingResolution(frames, state.ratio, state.full); frames.length = 0; }
    const { viewport, setDpr } = get();
    if (viewport.dpr !== state.ratio) setDpr(state.ratio);
  });
  return null;
}
