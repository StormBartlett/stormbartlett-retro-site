# Does my portfolio need two graphics cards and a Rust renderer?

**Short potential 94/100**

## What changed

I rebuilt the workstation around two triple-fan cards in `989ba04`, improved how the mouse grabs and slides in `acd597a` and `dc1d5fe`, and added a close-up and Gene Lab in `01664ab`. The scene bridge in `0806bdd` feeds the Rust renderer in `fe5c921`. Commit `96238bf` puts both renderers behind one switch and times the same orbit.

## Why this is interesting

The opening shot looks like a PC build. Pull back and the whole thing is a website, down to the mouse moving a second cursor. Then the viewer gets to guess whether Rust makes it smoother.

## 30-second script

- **0–4 s** Start tight on the two rows of spinning fans. “I put two graphics cards in my portfolio.”
- **4–9 s** Hit Full desk and drag the virtual mouse. “Even this mouse moves the cursor on that monitor.”
- **9–15 s** Open Gene Lab. “These three threads are actually racing to find a shorter route.”
- **15–23 s** Cut between matching camera sweeps. “Then I wrote a Rust renderer for the same scene. Would you spot the difference?”
- **23–30 s** Reveal the results. “Both hit 60 frames a second. Rust got the desk ready 64 milliseconds sooner on my Mac. Which lighting would you keep?”

## How to shoot it

Open `/?renderer=webgpu&rig=rgb` in a production build. Use GPU, Full desk, and Shift while dragging the mouse. Close Gene Lab, run the orbit, switch to WebGL and run again without resizing. Match the fan position at the edit. The desktop stays in React. Three.js provides the shared scene and the Rust build sends cached geometry and transforms through wgpu and WGSL.

The numbers are medians of three local runs per renderer on an M1 Max in headless Chrome at 1280 × 800 with reduced motion. Navigation to the app’s first switch-end mark took 509 ms with WebGL and 445 ms with WebGPU. Both delivered 60 fps in the four-second orbit. Frame times at p95 were 18.1 ms and 17.2 ms respectively. These measure browser frame intervals and the app’s ready signal. Lighting differs, and the refresh rate can hide extra GPU capacity.
