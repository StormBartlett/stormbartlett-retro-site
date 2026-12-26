"use client";

import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import DesktopOS from "./DesktopOS";
import { openDesktopApp } from "./openDesktopApp";
import FormingDesk from "./FormingDesk";
import EasterEggs from "./EasterEggs";
import { opensInModel, rendererLink } from "./bootView";
import EraBackdrop from "./eras/EraBackdrop";
import { installEraMorph } from "./eras/eraMorph";
import { applyTheme } from "./eras/theme";
import { era, initialEra, useEra } from "./eras";
import {
  FullscreenProvider,
  readStoredSetting,
  useFullscreen,
  useIsMobileViewport,
  useMediaQuery,
  writeStoredSetting,
} from "./FullscreenContext";

type ViewMode = "model" | "desktop";

const MOBILE_VIEW_MODE_KEY = "nx-mobile-view-mode";

/** Screen-reader status only: what visitors see while the 3D code arrives is FormingDesk over the rain. */
function ModelLoading() {
  return <span role="status" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>Loading 3D view</span>;
}

// Three.js is only fetched once the visitor is actually in model mode.
const loadHardware = () => import("./Hardware3D");
const Hardware3DLink = dynamic(() => import("./Hardware3D").then(module => module.Hardware3DLink));
type HardwareView = Awaited<ReturnType<typeof loadHardware>>["default"];
// Visitors who land in 3D: fetch its code with the page rather than after hydration.
if (typeof window !== "undefined") {
  try { if (opensInModel()) void loadHardware().catch(() => {}); } catch {}
}

/** Chunk, WebGL-context and GLB failures all land here and fall back to the flat desktop. */
class ModelErrorBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("3D view unavailable, using the desktop view instead.", error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function HomeContent() {
  const isMobile = useIsMobileViewport();
  const isPortrait = useMediaQuery("(orientation: portrait)");
  const { isFullscreen, setFullscreen } = useFullscreen();
  const [compareMode,setCompareMode]=useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<ViewMode>("desktop");

  // Runs in the same effect flush as FullscreenProvider's load, so both settings apply in one render.
  useEffect(() => {
    // `?view=model` deep-links phones straight into the 3D desk without changing their saved choice.
    setCompareMode(rendererLink(window.location.search));
    const linked = new URLSearchParams(window.location.search).get("view") === "model";
    if (linked || readStoredSetting(MOBILE_VIEW_MODE_KEY) !== "desktop") setMobileViewMode("model");
    setSettingsLoaded(true);
  }, []);

  // The server and first client render are always the usable flat desktop; use the saved view after hydration.
  const [modelFailed, setModelFailed] = useState(false);
  const viewMode: ViewMode = modelFailed || !settingsLoaded ? "desktop" : compareMode ? "model" : isMobile ? mobileViewMode : isFullscreen ? "desktop" : "model";
  // Allocate the renderer only after the first visit; retain its uploaded resources for instant returns.
  const [modelVisited, setModelVisited] = useState(false);
  // Until the scene draws its first frame, a 2D stand-in shows the desk forming where it will appear.
  const [sceneLive, setSceneLive] = useState(false);
  const sceneStarted = useCallback(() => setSceneLive(true), []);
  useEffect(() => { if (viewMode === "model") setModelVisited(true); }, [viewMode]);
  /*
   * The 3D view is held in state rather than rendered through next/dynamic. A Suspense
   * fallback committed at hydration makes React hold the revealed content back for 300 ms,
   * which left the main thread idle while the code was already here. A plain state update
   * (not a transition) commits as soon as the chunk has been evaluated.
   */
  const [Hardware, setHardware] = useState<HardwareView | null>(null);
  useEffect(() => {
    if (!settingsLoaded || isMobile) return;
    let cancelled = false;
    const prepare = () => {void loadHardware().then(module => {if (!cancelled) module.preloadHardware();}).catch(() => {});};
    const timer = window.setTimeout(prepare, 700);
    return () => {cancelled = true;window.clearTimeout(timer);};
  }, [settingsLoaded, isMobile]);

  const changeViewMode = useCallback(
    (mode: ViewMode) => {
      setCompareMode(false);
      if (mode === "model") setModelFailed(false);
      if (isMobile) {
        setMobileViewMode(mode);
        writeStoredSetting(MOBILE_VIEW_MODE_KEY, mode);
      } else {
        setFullscreen(mode === "desktop");
      }
    },
    [isMobile, setFullscreen]
  );
  const enterDesktop = useCallback(() => changeViewMode("desktop"), [changeViewMode]);
  const generation = era(useEra());
  useEffect(() => { applyTheme(initialEra()); return installEraMorph(); }, []);
  /** Shortcuts in the 3D view land on the flat desktop with that window already open. */
  const openOnDesktop = (id: string) => { enterDesktop(); openDesktopApp(id); };
  const modelUnavailable = useCallback(() => {setModelFailed(true);enterDesktop();}, [enterDesktop]);
  useEffect(() => {
    if ((viewMode !== "model" && !modelVisited) || Hardware) return;
    let cancelled = false;
    // A chunk that fails to load lands on the flat desktop, as a render failure does.
    loadHardware().then(module => { if (!cancelled) setHardware(() => module.default); }, () => { if (!cancelled) modelUnavailable(); });
    return () => { cancelled = true; };
  }, [viewMode, modelVisited, Hardware, modelUnavailable]);

  /*
   * One DesktopOS instance lives for the whole session so open windows and app
   * state survive view changes. React always sees `host` as a child of `home`;
   * model mode moves that DOM node into the 3D screen slot. `home` never
   * unmounts, so React never needs to remove `host` from a parent it no longer has.
   */
  const homeRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const screenSlotRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    // The pre-hydration boot flag only hides the flat desktop until React decides the view.
    if (settingsLoaded) delete document.documentElement.dataset.boot;
  }, [settingsLoaded, viewMode]);

  useLayoutEffect(() => {
    viewModeRef.current = viewMode;
    const home = homeRef.current;
    const host = hostRef.current;
    // Same commit as the 3D tree's removal, so the desktop is never missing for a paint.
    if (viewMode === "desktop" && home && host && host.parentElement !== home) {
      home.appendChild(host);
      // DesktopOS re-clamps icons on resize; the available area has just changed.
      window.dispatchEvent(new Event("resize"));
    }
    if (viewMode === "model" && host && screenSlotRef.current) {
      screenSlotRef.current.appendChild(host);
      window.dispatchEvent(new Event("resize"));
    }
  }, [viewMode]);

  const attachToScreenSlot = useCallback((slot: HTMLElement, mounted = true) => {
    const host = hostRef.current;
    if (!mounted) {
      if (screenSlotRef.current !== slot) return;
      screenSlotRef.current = null;
      if (host && homeRef.current) homeRef.current.appendChild(host);
      return;
    }
    screenSlotRef.current = slot;
    // The slot can mount late, after the visitor has already left model mode.
    if (viewModeRef.current !== "model" || !host) return;
    slot.appendChild(host);
    window.dispatchEvent(new Event("resize"));
  }, []);

  return (
    <>
      {/* Hidden while the 3D screen loads; the host is moved out of here once its slot exists. */}
      <div ref={homeRef} data-flat-home style={{ width: "100%", height: "100%", display: viewMode === "model" ? "none" : "block" }}>
        <div ref={hostRef} style={{ width: "100%", height: "100%" }}>
          <DesktopOS
            embedded
            modelScreen={viewMode === "model"}
            mobileVariant={isMobile ? (isPortrait ? "portrait" : "landscape") : undefined}
            viewMode={viewMode}
            onViewModeChange={changeViewMode}
          />
        </div>
      </div>

      {!modelFailed && (viewMode === "model" || modelVisited) && (
        <>
          {viewMode === "model" && <EraBackdrop />}
          {viewMode === "model" && !sceneLive && <FormingDesk />}
          <ModelErrorBoundary onError={modelUnavailable}>
            <div aria-hidden={viewMode !== "model"} inert={viewMode !== "model"} style={{ position: "fixed", inset: 0, visibility: viewMode === "model" ? "visible" : "hidden", pointerEvents: viewMode === "model" ? "auto" : "none" }}>
              {Hardware
                ? <Hardware active={viewMode === "model"} onScreenSlot={attachToScreenSlot} onScreenTap={isMobile ? enterDesktop : undefined} onFirstFrame={sceneStarted} />
                : <ModelLoading />}
            </div>
          </ModelErrorBoundary>
          {/* Plain DOM so it works while the model loads, and if WebGL never starts. */}
          {viewMode === "model" && <>
            <header className="era-root hud hud-id">
              <strong>Storm Bartlett</strong>
              <span>Software developer</span>
              <nav aria-label="Portfolio">
                <button type="button" onClick={() => openOnDesktop("about-portfolio")}>About</button>
                <button type="button" onClick={() => openOnDesktop("projects")}>Projects</button>
                <button type="button" onClick={() => openOnDesktop("skills-md")}>Skills</button>
                <a href="https://github.com/stormbartlett" target="_blank" rel="noopener noreferrer">GitHub</a>
                <a href="https://www.linkedin.com/in/stormbartlett/" target="_blank" rel="noopener noreferrer">LinkedIn</a>
              </nav>
            </header>
            <div className="era-root hud hud-enter">
              <button type="button" onClick={enterDesktop} title={`Open ${generation.os} full screen`}>Enter Desktop</button>
            </div>
          </>}
        </>
      )}
      {/* Its own boundary, or the whole page would wait for the 3D code before it comes alive. */}
      <Suspense fallback={null}><Hardware3DLink /></Suspense>
      <EasterEggs flat={viewMode === "desktop"} />
    </>
  );
}

export default function Home() {
  return (
    <FullscreenProvider>
      <HomeContent />
    </FullscreenProvider>
  );
}
