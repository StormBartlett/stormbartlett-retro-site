"use client";

import dynamic from "next/dynamic";
import { createContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import EraArt, { EraGlyph } from "./eras/EraArt";

const loading = () => <div className="app-loading" role="status">Loading…</div>;
export const portfolioApps = [
  { id: "project-tasks", name: "Project Manager", description: "Current work", glyph: "tasks" },
  { id: "finder", name: "Files", description: "Portfolio and your notes", glyph: "folder" },
  { id: "terminal", name: "Terminal", description: "Commands about Storm", glyph: "terminal" },
  { id: "preferences", name: "Control Panel", description: "Wallpaper and motion", glyph: "settings" },
] as const;
/** Experiments. They are apps on every computer, but only at /debug. */
export const debugApps = [
  { id: "blog", name: "Blog", description: "Posts on a map, with dummy text", glyph: "icon-file-txt" },
  { id: "continuous-ui", name: "Continuous UI", description: "The original by Sun Chuánqí", glyph: "link" },
] as const;
export const DebugContext = createContext(false);
export const DebugApps = ({ children }: { children: ReactNode }) => <DebugContext.Provider value={true}>{children}</DebugContext.Provider>;

export const appComponents: Record<string, ComponentType<{ onOpenApp?: (id: string) => void }>> = {
  finder: dynamic(() => import("./apps/FinderApp"), { loading }),
  "project-tasks": dynamic(() => import("./apps/ProjectTasks"), { loading }),
  terminal: dynamic(() => import("./apps/TerminalApp"), { loading }),
  preferences: dynamic(() => import("./apps/ControlPanel"), { loading }),
  blog: dynamic(() => import("./apps/FrameApp").then(module => module.BlogApp), { loading }),
  "continuous-ui": dynamic(() => import("./apps/FrameApp").then(module => module.ContinuousApp), { loading }),
};

/** The 1984 drawing of an app. Names with `icon-` are in the sprite (layout.tsx). */
export function AppGlyph({ glyph, size = 32 }: { glyph: string; size?: number }) {
  if (glyph.startsWith("icon-")) return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><use href={`#${glyph}`}/></svg>;
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" shapeRendering="crispEdges">
    {glyph === "folder" ? <><path d="M3 8h10l3 4h13v15H3z" fill="var(--app-icon-fill,#f3e8bb)"/><path d="M3 14h26M8 19h7"/></> :
    glyph === "terminal" ? <><path d="M3 6h26v21H3z" fill="var(--app-icon-fill,#cdd7f5)"/><path d="M3 11h26m-21 5 4 3-4 3m7 0h7M6 8h2m2 0h2"/></> :
    glyph === "tasks" ? <><path d="M5 5h22v23H5z" fill="var(--app-icon-fill,#cce4cf)"/><path d="M5 11h22M9 16l2 2 3-4m3 2h6M9 23h4m4 0h6M12 3h8v5h-8z"/></> :
    glyph === "link" ? <><path d="M4 7h14v18H4z" fill="var(--app-icon-fill,#d0d9df)"/><path d="M14 17 27 4M18 4h9v9"/></> :
    glyph === "settings" ? <><path d="M4 5h24v23H4z" fill="var(--app-icon-fill,#d0d9df)"/><path d="M10 9v15m6-15v15m6-15v15M7 13h6m0 7h6m0-9h6" strokeWidth="2"/></> :
    null}
  </svg>;
}

/** Pixel-art magnifying glass: a chunky lens ring and a stepped handle. */
export function PixelGlass({ size = 18 }: { size?: number }) {
  return <svg className="pixel-glass" width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true" fill="currentColor">
    <path d="M3 0h4v1h1v1h1v1h1v4h-1v1h-1v1h-1v1h-4v-1h-1v-1h-1v-1h-1v-4h1v-1h1v-1h1zM3 2v1h-1v4h1v1h4v-1h1v-4h-1v-1z"/>
    <path d="M3 3h1v1h-1z" opacity=".55"/>
    <path d="M8 8h1v1h1v1h1v1h1v1h-2v-1h-1v-1h-1v-1h-1v-1h1z"/>
  </svg>;
}

/** What opens from the desktop itself rather than as an app. */
const PLACES = [
  { id: "about-portfolio", name: "About Storm", description: "Software developer", glyph: "icon-file-about" },
  { id: "projects", name: "Projects", description: "Noteception, Falling Sand", glyph: "folder" },
  { id: "skills-md", name: "SKILL.md", description: "Skill files for agents", glyph: "icon-file-skills" },
  { id: "skills", name: "Skills.txt", description: "Languages and frameworks", glyph: "icon-file-txt" },
];
const LINKS = [
  { id: "github", name: "GitHub", description: "github.com/stormbartlett", glyph: "link", href: "https://github.com/stormbartlett" },
  { id: "linkedin", name: "LinkedIn", description: "linkedin.com/in/stormbartlett", glyph: "link", href: "https://www.linkedin.com/in/stormbartlett/" },
];

export function AppLauncher({ onOpenApp, onClose, initialQuery = "", debug = false }: { debug?: boolean; onOpenApp: (id: string) => void; onClose: () => void; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const choices = [...PLACES, ...portfolioApps, ...debug ? debugApps : [], ...LINKS].filter(app => `${app.name} ${app.description}`.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => { previousFocus.current = document.activeElement as HTMLElement; input.current?.focus(); return () => previousFocus.current?.focus(); }, []);
  const launch = (id: string) => {
    const link = LINKS.find(entry => entry.id === id);
    if (link) window.open(link.href, "_blank", "noopener,noreferrer");
    else onOpenApp(id);
    onClose();
  };
  return <div className="launcher-backdrop" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="app-launcher" role="dialog" aria-modal="true" aria-label="Find an app" onKeyDown={e => {
      if(e.key === "Escape") { e.preventDefault(); onClose(); }
      if(e.key === "ArrowDown") { e.preventDefault(); setIndex(i => Math.min(choices.length - 1, i + 1)); }
      if(e.key === "ArrowUp") { e.preventDefault(); setIndex(i => Math.max(0, i - 1)); }
      if(e.key === "Enter" && e.target === input.current && choices[index]) { e.preventDefault(); launch(choices[index].id); }
      if(e.key === "Tab") { const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button,input')); const first=items[0],last=items[items.length-1]; if(e.shiftKey && document.activeElement === first){e.preventDefault();last?.focus();} else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();} }
    }}>
      <div className="launcher-title" aria-hidden="true"><span>Find app</span></div>
      <div className="launcher-search"><EraGlyph glyph="search" size={22}><PixelGlass size={22}/></EraGlyph><input ref={input} aria-label="Search apps" placeholder="Search apps" value={query} onChange={e => {setQuery(e.target.value);setIndex(0);}}/><button aria-label="Close app search" onClick={onClose}>Esc</button></div>
      <div className="launcher-results">{choices.map((app,i) => <button key={app.id} className={i === index ? "active" : ""} onClick={() => launch(app.id)} onMouseEnter={() => setIndex(i)}><EraArt id={app.id} size={32}><AppGlyph glyph={app.glyph}/></EraArt><span><strong>{app.name}</strong><small>{app.description}</small></span><span aria-hidden="true">↵</span></button>)}{!choices.length && <p>No apps found.</p>}</div>
      <footer>↑↓ Move · ↵ Open · ⌘K / Ctrl K</footer>
    </section>
  </div>;
}
