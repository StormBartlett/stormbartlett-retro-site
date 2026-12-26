import { DEFAULT_HARDWARE, HARDWARE_PROFILES, HARDWARE_STORAGE_KEY, ROUNDED_MAC_ASSET } from "./hardwareProfiles";
import { OAK_URL, rendererUrl } from "./modelUrl";

/**
 * Whether this visit opens on the 3D view. Default to 3D unless the visitor saved the flat
 * desktop. A model link overrides the phone preference. page.tsx agrees after hydration.
 *
 * It runs twice: as an inline script before first paint (so the flat desktop is never painted
 * only to be swapped for the 3D view), and at module load to start the 3D code early. The inline
 * copy has to be a plain expression string; bootView.test.ts checks both agree.
 */
const MOBILE = "(max-width: 900px), (pointer: coarse)";

export const MODEL_BOOT_TEST = `(/^(webgl|webgpu)$/.test(new URLSearchParams(location.search).get("renderer")) || (matchMedia(${JSON.stringify(MOBILE)}).matches?(localStorage.getItem("nx-mobile-view-mode")!=="desktop"||new URLSearchParams(location.search).get("view")==="model"):localStorage.getItem("nx-fullscreen")!=="1"))`;

export function rendererLink(search:string) {
  const renderer=new URLSearchParams(search).get("renderer");
  return renderer==="webgpu" || renderer==="webgl";
}

export function opensInModel(): boolean {
  if (rendererLink(window.location.search)) return true;
  if (window.matchMedia(MOBILE).matches) {
    return window.localStorage.getItem("nx-mobile-view-mode") !== "desktop" || new URLSearchParams(window.location.search).get("view") === "model";
  }
  return window.localStorage.getItem("nx-fullscreen") !== "1";
}

/** Inline, pre-paint copy of `initialEra` (eras.ts) for the document head. */
export const ERA_BOOT_SCRIPT = `try{var e=new URLSearchParams(location.search).get("rig"),i=${JSON.stringify(HARDWARE_PROFILES.map(profile => profile.id))};if(i.indexOf(e)<0)e=localStorage.getItem(${JSON.stringify(HARDWARE_STORAGE_KEY)});document.documentElement.dataset.era=i.indexOf(e)<0?"${DEFAULT_HARDWARE}":e}catch(e){document.documentElement.dataset.era="${DEFAULT_HARDWARE}"}`;

/**
 * Everything the first 3D frame waits for, asked for from the document head instead of one after
 * another as the code that needs it arrives: this visitor's own computer, the desk's oak and the
 * renderer. Runs after ERA_BOOT_SCRIPT. A visit to the flat desktop preloads nothing.
 */
export const PRELOAD_BOOT_SCRIPT = `try{var d=document;if(d.documentElement.dataset.boot==="model"){var p=function(h,a,r){var l=d.createElement("link");l.rel=r||"preload";if(a)l.as=a;l.href=h;l.crossOrigin="anonymous";d.head.appendChild(l)},m=${JSON.stringify(Object.fromEntries(HARDWARE_PROFILES.map(profile => [profile.id, profile.asset])))},k=d.documentElement.dataset.era;p(k==="classic"&&localStorage.getItem("storm-mac-soft-case-v1")==="1"?${JSON.stringify(ROUNDED_MAC_ASSET)}:m[k],"fetch");p(${JSON.stringify(OAK_URL)},"image");if(navigator.gpu&&new URLSearchParams(location.search).get("renderer")!=="webgl"){p(${JSON.stringify(rendererUrl("desk.js"))},"","modulepreload");p(${JSON.stringify(rendererUrl("desk_bg.wasm"))},"fetch")}}}catch(e){}`;
