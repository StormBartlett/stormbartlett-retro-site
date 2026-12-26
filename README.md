# Storm OS

Storm Bartlett’s personal portfolio, disguised as a small retro computer. Next.js, React, TypeScript, Three.js; original browser-local mini apps.

## Run

```sh
npm ci
npm run dev
```

Open the URL printed by Next.js. `npm run build` produces the production build; `npm start` serves it. `npm test` runs the Vim editor, filesystem integrity, and app-launch integration tests. `npm run lint` checks source.

## Compare the desk renderers

Use a production build for timings. Run `npm run build && npm start` and open [Rust with WebGPU](http://localhost:3000/?perf&renderer=webgpu&rig=rgb) or [Three.js with WebGL](http://localhost:3000/?perf&renderer=webgl&rig=rgb). Both links open the same workstation. The regular home page starts with Rust and WebGPU on supported devices, then falls back to WebGL or the flat desktop. The comparison panel appears only with both the perf and renderer parameters. WebGPU needs localhost or HTTPS and a compatible browser and adapter. If startup fails, the panel explains the switch back to WebGL.

1. Choose **Run test** once the models finish loading. Keep the tab in front. You get half a second of warmup and four seconds of camera motion.
2. Switch renderers in the panel and run again. The panel keeps each computer’s last two results for this visit, one per renderer. Match the pixel dimensions before comparing. Higher fps and lower p95 frame times are better. The browser can cap both at the display refresh rate.
3. Drag the physical mouse or swipe the laptop trackpad to move the on-screen pointer. Tap to click. Hold Shift for fine control.

The Rust build owns the canvas through `wgpu`. The desktop, scene graph, camera and pointer handling stay shared in React and Three.js. The bridge caches geometry and submits transforms and materials to WebAssembly. Canvases are copied on the GPU and never read back. In the browser, `three` means `src/app/threeCore.ts`, which has no WebGL renderer in it; the fallback loads that with `webglRenderer.ts`. The custom WGSL lighting differs from WebGL, so compare the appearance too. Frame timings include browser scheduling and JavaScript work.

The generated files in `public/rust-gpu` are checked in. After changing Rust or shaders, install wasm-pack, add the `wasm32-unknown-unknown` target and run

```sh
cargo test --locked --manifest-path rust-gpu/Cargo.toml
./rust-gpu/build.sh
npm test
npm run build
```

## Explore

- **About Storm / Project Manager:** portfolio and current Noteception / UNSW work, with a separate visitor task list.
- **Files:** nested folders, breadcrumbs, search and type filters, icon/list views, editable visitor notes. Original portfolio files stay protected.
- **Playground:** Pixel Studio (drawing tools, fill, history, PNG export), Sound Lab (chiptune sequencer/WAV export), Focus Garden, Post Office (SVG postcards), Terminal, and Control Panel.
- **Games:** Star Patrol, Balloon Bastion, Mossblade, Snake Garden, and Falling Sand.
- **Search:** click the magnifier or press Command/Ctrl K. Desktop icons open with double-click; touch and keyboard activation open directly.

## Games

All art is original procedural pixel art; these are small browser games, with no third-party game assets.

| Game | Controls / objective |
| --- | --- |
| Star Patrol | Select rangers; right-click to move/attack. On touch, Squad → Move/Attack → tap map. Train reinforcements and protect the relay through four waves. Space pauses. |
| Balloon Bastion | Select a tower, place it on grass, start a round. Select placed towers to upgrade/sell. Protect your lives through 12 rounds. |
| Mossblade | WASD/arrows move; Space/J swings. Touch D-pad and sword button provided. Find three sunstones and reach the north arch. |
| Snake Garden | Focus the game, then use arrows/WASD, swipe, or touch D-pad. |

New games pause when the browser tab hides or another app takes focus; resume explicitly. Closing a game ends its current session.

## Local data

Notes, task lists, artwork, postcard drafts, compositions, preferences, and scores stay in this browser profile. No server database or public guestbook. Restricted storage falls back to the current session; clearing site data removes saved work. Export artwork, audio, and postcards to keep copies.

## Implementation

`PortfolioApps.tsx` is the lazy-loaded app registry and shared launcher. Each mini app owns its component and CSS module under `src/app/apps`. `finderModel.ts` validates stored visitor files and rejects filesystem cycles and app injection. `DesktopOS.tsx` owns windows and legacy desktop interactions; `storm-app-focus` pauses background games. `RetroHardware.tsx` creates the keyboard and mouse using instanced keys and a local label atlas; its gesture events connect to desktop actions. The physical mouse moves a screen pointer and activates controls; physical keys type into the last focused input. Drag/throw either device, or tap the selected computer to bring them back.

The default desktop and phone view is 3D. The flat desktop preference is remembered separately for each. Desktop/model view and CSS3D screen alignment need real-device checks in iOS Safari, Chrome iOS, and embedded webviews before claiming complete cross-browser parity. See `docs/portfolio-review.md` for the review findings.

## Hardware collection

There are four computers: Classic Mac (1984), Studio Laptop (2001), RTX Workstation (2026) and Glasses (2029). A first visit opens on the workstation; after that the site remembers the last one. Open windows and icons keep their places when the computer changes, and go back exactly on the screen they were arranged on. Changing between them is hidden: see [On the desk](#on-the-desk). These are original Blender models, with their screen placement and framing exported alongside the glTF assets. The desktop stays mounted while hardware changes, so open apps and in-memory work survive. The laptop's baked keycaps carry key metadata and can type into desktop inputs; the other machines retain draggable external peripherals.

Regenerate geometry and the manifest with Blender 4.1 or later:

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --python assets/blender/build_hardware.py -- --output public/models
```

Then compress what Blender wrote. Run it after every rebuild, before a deploy:

```bash
npm run models:optimize
```

It is safe to run again: files it has already compressed are left byte for byte alone, and `node scripts/optimize-models.mjs --check` only reports. The decoder already ships with the 3D code, so nothing is fetched from a CDN.

Optional `--sources <directory>` saves editable `.blend` files. Models use local geometry/materials and no remote textures. Baked pictures become WebP in the compression step. The selected hardware loads first. The computers a visitor can reach next are loaded, built and uploaded to the GPU in idle time, so a switch only changes which one is visible. The three rigs use the same OS with responsive screen sizes rather than separate app implementations.


## On the desk

- Drag a case, monitor or tower by its housing. The live screen stays clickable. Dropping a computer beyond the edge restores the setup.
- Orbit and zoom around the live screen. After dragging the computer, release it to recenter the view. Double-click empty desk or background to restore the camera and tidy the desk.
- The first sword rewind reveals a cup of coffee, a different cup for each computer. It stays unlocked through computer changes until you reset the desk or reload. The [coffee link](https://stormbartlett.com/?coffee) starts with the cup unlocked and keeps it on reset.
- Tap or drag the latte art to stir it; each refill brings a new drawing. Drag the mug by its body to move it or tap the body to pour. Moving the mouse or keyboard through a spill pushes the puddle. Switching computers gives you a fresh cup.
- The button on the stone moves forward one computer. Pulling the sword goes back to the 1984 Mac from any of them. In the terminal, `timetravel <year>` does both.
- **Enter Desktop** maximizes the Mac. **3D Desk** returns to the desk without closing any apps.

The Git branches `archive/portfolio-live-20261214` and `archive/portfolio-trial-20261214` preserve the previous production source and renderer experiment respectively.

The puddle uses a filtered thickness field to raise a mesh above the desk. Impacts send ripples through it and the studio reflection moves with the camera. This adapts ideas from [Screen Space Fluid Rendering with Curvature Flow](https://pure.rug.nl/ws/portalfiles/portal/14497408/05c5.pdf#page=8) to a small texture in desk coordinates shared by both renderers.

## Desk artwork

- [Oak Wood Planks](https://polyhaven.com/a/oak_wood_planks) by Dimitrios Savva via Poly Haven (CC0), cropped and darkened.

## Retro interactions

The classic Mac defaults to a tapered angular case. **Case: angular / rounded** restores the earlier model instantly; its original GLB is retained. Mouse and keyboard use blockier geometry and collide with each other and the computer. Hardware changes are kept in a separate commit for a complete revert.

Games is a plain folder. Games boot into play/building; **Esc / ?** opens controls and pause/resume. Desktop files keep their artwork while dragging into/out of folders and Trash. New folders and moved subtrees can nest five levels; older deep Finder notes remain readable. Finder also supports cut/paste and undoing moves.

See [interaction notes](docs/retro-interactions.md) for implementation and validation details.
