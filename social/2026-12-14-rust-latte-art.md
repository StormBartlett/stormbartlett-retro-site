# The Rust logo in my coffee moves

**Short potential 88/100**

## What changed

In `55fa5c7` I put a maroon mug on a cork coaster, shaded the desk with scanned oak and added a Rust logo to the milk foam. The coffee level drops, splashes join and the computer mouse can push a puddle.

## Why film it

The logo gives viewers a fixed point to watch as the foam tilts. Follow a single drop to the desk, then slide the mouse across it. That second interaction is the reveal.

## 20-second script

- **0–4 s** Orbit above the mug. “My portfolio runs on Rust. So does my coffee.”
- **4–9 s** Tap the mug twice. “Watch the logo sink with every pour.”
- **9–15 s** Drag the physical mouse through the puddle. “I tried moving the mouse out of the way. Made it worse.”
- **15–20 s** Reset and match the opening shot. “One click for a refill.”

## How it works

I drew the Rust logo onto a foam texture and applied it to a flexible circular mesh. Each airborne drop follows gravity. On contact, drops add thickness to a small shared texture. Their edges blend as they spread. The mouse sweeps a path between successive positions and pushes the coffee it touches, even on a fast flick.
