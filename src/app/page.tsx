"use client";

import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import styles from "./Studio.module.css";
import dynamic from "next/dynamic";
import DesktopOS from "./DesktopOS";
import FormingDesk from "./FormingDesk";
import { opensInModel, rendererLink } from "./bootView";
import MatrixBackground from "./MatrixBackground";
import {
  FullscreenProvider,
  readStoredSetting,
  useFullscreen,
  useIsMobileViewport,
  useMediaQuery,
  writeStoredSetting,
} from "./FullscreenContext";

const GeneLab = dynamic(() => import("./lab/GeneLab"), { ssr: false });

type ViewMode = "model" | "desktop";

const MOBILE_VIEW_MODE_KEY = "nx-mobile-view-mode";

/** Screen-reader status only: what visitors see while the 3D code arrives is FormingDesk over the rain. */
function ModelLoading() {
  return <span role="status" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>Loading 3D view</span>;
}

// Three.js is only fetched once the visitor is actually in model mode.
const loadHardware = () => import("./OldMac3D");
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
  const [labOpen,setLabOpen]=useState(false);
  useEffect(()=>{
    const showLab=()=>setLabOpen(true);
    window.addEventListener("storm-gene-lab",showLab);
    return ()=>window.removeEventListener("storm-gene-lab",showLab);
  },[]);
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
    if (linked || readStoredSetting(MOBILE_VIEW_MODE_KEY) === "model") setMobileViewMode("model");
    setSettingsLoaded(true);
  }, []);

  // The server and first client render are always the usable flat desktop; phones stay on it by default.
  const [modelFailed, setModelFailed] = useState(false);
  const viewMode: ViewMode = modelFailed || !settingsLoaded ? "desktop" : compareMode ? "model" : isMobile ? mobileViewMode : isFullscreen ? "desktop" : "model";
  // Allocate WebGL only after the first visit; retain its uploaded resources for instant returns.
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
      {labOpen && <GeneLab close={()=>setLabOpen(false)}/>}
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
          {viewMode === "model" && <MatrixBackground colorMode="custom" hue={166} opacity={.26} density={.64} speed={.07} fontSize={13} saturation={54} background="#0a1a21" glowAmount={4} />}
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
            <header className={styles.header}>
              <div className={styles.brand}>
                <svg className={styles.mark} viewBox="0 0 32 36" fill="currentColor" aria-hidden>
                  <path d="M14 1h15L16 15h12L5 36l8-16H2z"/>
                </svg>
                <div><strong>Storm Bartlett</strong><small>Software engineer</small></div>
              </div>
              <button type="button" onClick={()=>setLabOpen(true)}>
                <svg viewBox="0 0 32 18" aria-hidden className={styles.helix} stroke="currentColor" strokeWidth="1.6" fill="none">
                  <path d="M1 3c10 0 10 12 20 12 5 0 8-4 10-7M1 15C11 15 11 3 21 3c5 0 8 4 10 7"/>
                  <path d="M4 5v8m4-6v4m7-4v4m4-7v10m4-10v10m4-8v6" opacity=".65"/>
                </svg>
                Gene Lab
              </button>
              <button type="button" className={styles.enter} onClick={enterDesktop}>Enter Desktop</button>
            </header>
            <div className={styles.hints} aria-hidden>
              <span><svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-30 12 12)"/><circle cx="12" cy="12" r="2"/></svg>Drag to orbit</span>
              <span><svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="7"/><path d="M12 6v4"/></svg>Scroll to zoom</span>
            </div>
          </>}
        </>
      )}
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
