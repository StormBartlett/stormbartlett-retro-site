# Hardware collection

Four original Blender rigs share the same mounted portfolio desktop:

- **Classic Mac:** angular ivory case, CRT recess, glass gasket, floppy drive, rainbow badge, vents, carry handle and feet. The earlier rounded asset is retained.
- **Studio Laptop:** aluminium unibody that lies level on the desk, hinged 16:10 display, mesh key legends, clickable keycaps, search trackpad, speakers and ports.
- **RTX Workstation:** an unbranded curved ultrawide, a closed MacBook Pro lying flat with its logo lit, a Mac Studio, an unbranded mini PC, and a glass tower with a water-cooled RTX 5090. Each piece drags separately (`RIG_PARTS` in `hardwareProfiles.ts`).
- **Glasses (2029):** smart glasses, 15.5 cm wide, on a small stand. The visitor arrives wearing them: the desktop floats a metre away, laid out at exactly its size on the page so that its text lands one to one on the display (`panelPixels` and `flatPin` in `glasses.ts`). `SpatialScene.tsx` flies the glasses and places the panel, `GlassesView.tsx` draws the frame and the button that takes them off (Esc). All panes are liquid glass: `glassDesk.ts` reads their boxes from the page and `vendor/meniscus` draws them on one canvas, bending the rain and the desk behind them; without WebGL2 they are solid. `VoiceControl.tsx` is the microphone in the bar (`voice.ts` uses the browser's own speech recognition, `answers.ts` matches words with the site's files). The panel hangs where the monitors of the other years stand and grows as the glasses go on (`wornScale`); its windows may be dragged off it to anywhere on the page. `AgentsPanel.tsx` hangs beside it: four bots with written, not live, updates and a history each (`agents.ts`), their faces drawn in `botFaces.ts`.

`assets/blender/build_hardware.py` generates the self-contained GLBs and `hardware-manifest.json`. Screen dimensions/placement and camera framing are authored with the geometry, so every rig uses the same calculation on every browser. Optional `--sources <directory>` exports editable Blender files. Blender 4.1.1 generated these assets.

After a change to the water loop or motherboard, run `assets/blender/bake_card.py` first: it renders the metal, acrylic and LED light into `assets/blender/baked/`. After any rebuild, run `npm run models:optimize`.

## Runtime

The initial rig loads first, together with its code, the oak and the renderer. When its intro is over and the page is idle, `OldMac3D` prepares what a press can lead to: the next computer, then the Mac, then the rest. Preparing means parsing, batching (`prepareModel`), compiling and uploading, a few milliseconds at a time with WebGPU and through one discarded draw with WebGL. A rig then stays mounted and hidden with its keyboard, mouse and cup, muted for the pointer. Data Saver waits until the visitor reaches for the button. `eraMorph.ts` also paints the interface once, unseen, in the look of the next generation, so its fonts and the browser's own shaders are ready. Each asset is below 700 KB. Hardware lettering and reflections are local, with no remote HDRI or texture requests.

Every screen is 600 CSS pixels tall and as wide as its panel, except the glasses, which follow the page. The camera is framed on initial load or a meaningful viewport change. Manual orbit/zoom remains available. The same HTML host and app windows survive every switch.

The curved monitor's desktop follows its glass (`curvedScreen.ts`). Its width is measured along the arc. The wallpaper and bars are cut into 16 strips, and each icon, menu, window and status-line item gets its own projective `matrix3d` that lays it on the cylinder. Nothing around them is transformed, so z-index, hit testing and sharp text work as on a flat page. A window stays flat, so it is at most 760 px wide there. `desktopCoordinates.ts` maps the pointer back through the same cylinder.

The selected rig is saved using the existing protected storage helpers. The red button on the sword's stone goes one generation forward (scan line, 720 ms). Pulling the sword goes back to the 1984 Mac from anywhere (300 ms pull, 860 ms time-warp); on the Mac it only rattles. Both times live in `eras/timing.ts` and `SwordPedestal.tsx`. Nothing on the page names the button; it counts as an easter egg. Double-clicking empty space tidies the desk and recenters the camera.

The live screen takes its final CSS size in the first frame of a switch and only its matrix eases, so the desktop is laid out once. `AdaptiveResolution` draws fewer pixels only while an orbit cannot keep up, and returns to full sharpness 140 ms after the camera rests.

Seven PC blade groups rotate around their own hubs; housings and RGB rings stay fixed. A single timer requests at most 30 fps for visible fans. Static rigs, hidden model view and reduced-motion mode have no recurring fan timer. Shadow maps update for model transitions and peripheral motion, rather than for every fan frame. The studio keeps a single opted-in renderer alive for fast reopening.

The fixed-screen implementation is isolated in `3be32d1`. No Blender source or GLB file was changed. See [verification and review](fixed-screen-hardware.md).

## Validation of the first three rigs

- 86 automated tests passed, including GLB headers, embedded resources, size bounds, laptop interaction metadata, aperture ratios and phone/desktop framing.
- TypeScript, targeted ESLint and production build passed.
- Chromium visual checks cover all three rigs at desktop and 390×844 phone sizes, aligned live screens and saved model selection. An open calculator retained its value through hardware changes.
- After cycling laptop → RTX → laptop, clicking the built-in trackpad opened search and the physical 3 key entered `3`. External keyboard input also worked.
- On phones, View screen fit the display, tapping the display returned to the full desktop, and the hardware selector stayed clear of the model. No browser warnings/errors were recorded during the final check.
- Real iPhone Safari/Chrome and Android hardware still require device checks; viewport emulation does not establish native cross-browser parity.
