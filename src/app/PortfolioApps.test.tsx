import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/dynamic", () => ({ default: () => () => null }));
import { AppLauncher, portfolioApps, appComponents } from "./PortfolioApps";

let host: HTMLDivElement, root: Root;
beforeEach(() => { host=document.createElement("div");document.body.appendChild(host);root=createRoot(host); });
afterEach(() => { act(()=>root.unmount());host.remove();vi.restoreAllMocks(); });

function key(value: string, extra: KeyboardEventInit = {}) { act(()=>document.activeElement?.dispatchEvent(new KeyboardEvent("keydown",{key:value,bubbles:true,cancelable:true,...extra}))); }

describe("desktop app integration",()=>{
  it("has a loadable component for every advertised app",()=>{for(const app of portfolioApps) expect(appComponents[app.id],app.id).toBeDefined();expect(new Set(portfolioApps.map(a=>a.id)).size).toBe(portfolioApps.length);});
  it("focuses app search, launches filtered match with Enter, closes",()=>{const open=vi.fn(),close=vi.fn();act(()=>root.render(<AppLauncher onOpenApp={open} onClose={close} initialQuery="term"/>));expect(document.activeElement).toBe(host.querySelector("input"));key("Enter");expect(open).toHaveBeenCalledWith("terminal");expect(close).toHaveBeenCalledOnce();});
  it("supports arrows, Escape, and tab containment",()=>{const open=vi.fn(),close=vi.fn();act(()=>root.render(<AppLauncher onOpenApp={open} onClose={close}/>));key("ArrowDown");key("Enter");expect(open).toHaveBeenCalledWith("projects");key("Escape");expect(close).toHaveBeenCalledTimes(2);host.querySelector("input")!.focus();key("Tab",{shiftKey:true});expect(document.activeElement).toBe(Array.from(host.querySelectorAll("button")).at(-1));});
});
