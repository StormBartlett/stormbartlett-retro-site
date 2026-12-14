# I spilled coffee on my portfolio

**Short potential 95/100**

## What changed

The Rust and WebGPU desk became the default in `fe9ba1b`, with a dark oak finish and a pixel HUD. In `78566d7` the computer became draggable while its display stayed live. In `bd975b8` I added a glazed moon mug, a cappuccino that spills and a garnet pedestal that switches computers.

## Why film it

A drink tipping over next to a keyboard is instantly familiar. The surprise is seeing the cursor pull the whole computer away and the screen keep working.

## 25-second script

- **0–4 s** Zoom in on the cup. “I added coffee to my website. Then I made it a problem.”
- **4–9 s** Knock the mug against the keyboard. “Stop too fast and it spills.”
- **9–14 s** Slide the Mac away and click an icon. “Even when you move the computer, the desktop still works.”
- **14–20 s** Pull the sword twice. “And this is how you upgrade it.” Cut to the RGB fans.
- **20–25 s** Tap the mug again, then reset. “At least the cleanup takes one click.”

## How it works

The pointer follows a plane through the contact point. Desk collisions move smaller objects and the monitor’s projected corners keep the HTML desktop attached. A damped spring approximates the liquid surface. Overflow emits individual droplets that follow gravity, lose speed on contact and flatten out. The same Three.js scene feeds a Rust renderer compiled to WebAssembly and a WebGL fallback. The spiral and crystal sparkles use geometry visible in both.
