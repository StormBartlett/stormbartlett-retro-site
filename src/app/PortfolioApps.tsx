"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentType } from "react";
import EraArt from "./eras/EraArt";

const loading = () => <div className="app-loading" role="status">Loading…</div>;
export const portfolioApps = [
  { id: "games", name: "Games", description: "Games", glyph: "game", category: "Unwind" },
  { id: "star-patrol", name: "Star Patrol", description: "Real-time strategy", glyph: "terminal", category: "Games" },
  { id: "balloon-bastion", name: "Balloon Bastion", description: "Tower defence", glyph: "paint", category: "Games" },
  { id: "mossblade", name: "Mossblade", description: "Sword adventure", glyph: "plant", category: "Games" },
  { id: "finder", name: "Files", description: "Files and folders", glyph: "folder", category: "Explore" },
  { id: "project-tasks", name: "Project Manager", description: "Current work", glyph: "tasks", category: "Explore" },
  { id: "pixel-studio", name: "Pixel Studio", description: "Pixel editor", glyph: "paint", category: "Make" },
  { id: "terminal", name: "Terminal", description: "Command line", glyph: "terminal", category: "Explore" },
  { id: "sound-lab", name: "Sound Lab", description: "Music sequencer", glyph: "sound", category: "Make" },
  { id: "focus-timer", name: "Focus Garden", description: "Focus timer", glyph: "plant", category: "Unwind" },
  { id: "snake", name: "Snake Garden", description: "Snake", glyph: "snake", category: "Unwind" },
  { id: "postcards", name: "Post Office", description: "Postcard editor", glyph: "mail", category: "Make" },
  { id: "preferences", name: "Control Panel", description: "Desktop settings", glyph: "settings", category: "System" },
  { id: "relics", name: "Easter Eggs", description: "Hidden things found", glyph: "relic", category: "Explore" },
] as const;

export const appComponents: Record<string, ComponentType<{ onOpenApp?: (id: string) => void }>> = {
  games: Games,
  "star-patrol": dynamic(() => import("./apps/StarPatrol"), { loading }),
  "balloon-bastion": dynamic(() => import("./apps/BalloonBastion"), { loading }),
  mossblade: dynamic(() => import("./apps/Mossblade"), { loading }),
  finder: dynamic(() => import("./apps/FinderApp"), { loading }),
  "project-tasks": dynamic(() => import("./apps/ProjectTasks"), { loading }),
  "pixel-studio": dynamic(() => import("./apps/PixelStudio"), { loading }),
  terminal: dynamic(() => import("./apps/TerminalApp"), { loading }),
  "sound-lab": dynamic(() => import("./apps/SoundLab"), { loading }),
  "focus-timer": dynamic(() => import("./apps/FocusTimer"), { loading }),
  snake: dynamic(() => import("./apps/SnakeGarden"), { loading }),
  postcards: dynamic(() => import("./apps/Postcards"), { loading }),
  preferences: dynamic(() => import("./apps/ControlPanel"), { loading }),
  relics: dynamic(() => import("./apps/Relics"), { loading }),
};

export function AppGlyph({ glyph, size = 32 }: { glyph: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" shapeRendering="crispEdges">
    {glyph === "folder" ? <><path d="M3 8h10l3 4h13v15H3z" fill="var(--app-icon-fill,#f3e8bb)"/><path d="M3 14h26M8 19h7"/></> :
    glyph === "game" ? <><path d="M4 8h11l3 4h11v15H3V9z" fill="#e6d3a3"/><path d="M3 14h26"/><path d="M10 18h12v7H10z" fill="#eee9dc"/><path d="M13 19v5m-2-2h5m3-2h2m-1 3h2" stroke="#27272b" strokeWidth="2"/></> :
    glyph === "workshop" ? <><path d="M4 8h11l3 4h11v15H3V9z" fill="#b9c6c4"/><path d="M3 14h26"/><path d="m9 22 5-6 5 6-5 4z" fill="#e6d3a3"/><path d="M21 17h4v8h-4z" fill="#c88771"/></> :
    glyph === "paint" ? <><path d="M5 4h22v24H5z" fill="var(--app-icon-fill,#f2c9d8)"/><path d="m10 21 9-12 4 3-9 12-5 1zM9 7h5M20 23h4"/><path d="m18 11 4 3"/></> :
    glyph === "terminal" ? <><path d="M3 6h26v21H3z" fill="var(--app-icon-fill,#cdd7f5)"/><path d="M3 11h26m-21 5 4 3-4 3m7 0h7M6 8h2m2 0h2"/></> :
    glyph === "tasks" ? <><path d="M5 5h22v23H5z" fill="var(--app-icon-fill,#cce4cf)"/><path d="M5 11h22M9 16l2 2 3-4m3 2h6M9 23h4m4 0h6M12 3h8v5h-8z"/></> :
    glyph === "sound" ? <><path d="M3 7h26v20H3z" fill="var(--app-icon-fill,#ddd0ef)"/><path d="M7 11h18v8H7zM9 27l2-5h10l2 5"/><circle cx="11" cy="15" r="2"/><circle cx="21" cy="15" r="2"/></> :
    glyph === "plant" ? <><path d="m10 21 2 8h8l2-8z" fill="var(--app-icon-fill,#efc3a9)"/><path d="M16 21V9m0 7C5 18 5 8 5 8s11-1 11 8Zm0-4C27 14 27 4 27 4s-11-1-11 8Z" fill="#bbd4ae"/></> :
    glyph === "snake" ? <><path d="M6 7h17v6H11v6h13v7H6" strokeWidth="7"/><path d="M7 7h16v6H11v6h13v7H7" strokeWidth="4" stroke="var(--app-icon-fill,#9fbf91)"/><path d="M21 6h1m2 0h1M25 10h4"/></> :
    glyph === "mail" ? <><path d="M3 8h26v18H3z" fill="var(--app-icon-fill,#f0d7b9)"/><path d="m3 8 13 11L29 8M3 26l9-10m17 10-9-10"/></> :
    glyph === "relic" ? <><path d="M9 26h14v3H9zM12 22h8v4h-8z" fill="var(--app-icon-fill,#c9c6bb)"/><path d="m16 3 3 4v11h-6V7z" fill="#f0cf86"/><path d="M8 18h16v3H8z" fill="#8fb4e8"/></> :
    glyph === "settings" ? <><path d="M4 5h24v23H4z" fill="var(--app-icon-fill,#d0d9df)"/><path d="M10 9v15m6-15v15m6-15v15M7 13h6m0 7h6m0-9h6" strokeWidth="2"/></> :
    <><rect x="4" y="4" width="24" height="24" rx="3" fill="var(--app-icon-fill,#dfd1ee)"/><path d="M10 9v14m-7-7h14m5-5h2m-2 9h2"/></>}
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

const LINKS = [
  { id: "github", name: "GitHub", description: "github.com/stormbartlett", glyph: "folder", href: "https://github.com/stormbartlett" },
  { id: "linkedin", name: "LinkedIn", description: "linkedin.com/in/stormbartlett", glyph: "mail", href: "https://www.linkedin.com/in/stormbartlett/" },
];

export function AppLauncher({ onOpenApp, onClose, initialQuery = "" }: { onOpenApp: (id: string) => void; onClose: () => void; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const choices = [{id:"about-portfolio",name:"About Storm",description:"Software developer",glyph:"tasks"}, {id:"playground",name:"Playground",description:"Applications",glyph:"workshop"}, {id:"projects",name:"Projects",description:"NoteTime and other work",glyph:"folder"}, {id:"skills-md",name:"Skills",description:"SKILL.md",glyph:"tasks"}, ...portfolioApps, ...LINKS].filter(app => `${app.name} ${app.description}`.toLowerCase().includes(query.toLowerCase()));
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
      <div className="launcher-search"><PixelGlass size={26}/><input ref={input} aria-label="Search apps" placeholder="Search apps" value={query} onChange={e => {setQuery(e.target.value);setIndex(0);}}/><button aria-label="Close app search" onClick={onClose}>Esc</button></div>
      <div className="launcher-results">{choices.map((app,i) => <button key={app.id} className={i === index ? "active" : ""} onClick={() => launch(app.id)} onMouseEnter={() => setIndex(i)}><EraArt id={app.id} size={32}><AppGlyph glyph={app.glyph}/></EraArt><span><strong>{app.name}</strong><small>{app.description}</small></span><span aria-hidden="true">↵</span></button>)}{!choices.length && <p>No apps found.</p>}</div>
      <footer>↑↓ Move · ↵ Open · ⌘K / Ctrl K</footer>
    </section>
  </div>;
}

export function Games({ onOpenApp }: { onOpenApp?: (id: string) => void }) {
  const games = [...portfolioApps.filter(app => ["star-patrol", "balloon-bastion", "mossblade", "snake"].includes(app.id)), {id:"falling-sand",name:"Falling Sand",glyph:"paint"}];
  return <div className="games-library" role="group" aria-label="Games">{games.map(game=><button className="game-file" key={game.id} onClick={()=>onOpenApp?.(game.id)}><EraArt id={game.id} size={40}><AppGlyph glyph={game.glyph} size={40}/></EraArt><span>{game.name}</span></button>)}</div>;
}
