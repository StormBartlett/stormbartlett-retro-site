import type { CSSProperties, ReactNode } from "react";

/** [sprite glyph, plate, hue of its Aqua gel tile]. */
const ART: Record<string, [string, "app" | "doc" | "folder" | "bin", number]> = {
  "about-portfolio": ["person", "doc", 212], skills: ["list", "doc", 212], "skills-md": ["bolt", "doc", 268], projects: ["layers", "folder", 208],
  "project-tasks": ["tasks", "app", 140], terminal: ["terminal", "app", 222], finder: ["files", "app", 208], preferences: ["sliders", "app", 215],
  blog: ["list", "app", 192], "continuous-ui": ["layers", "app", 268],
  github: ["github", "app", 215], linkedin: ["linkedin", "app", 206], bin: ["trash", "bin", 210],
};

/**
 * One icon, drawn for every generation: the pixel original, and a glyph on a plate that Aqua, the
 * workstation and the glasses each finish in their own way. All are in the DOM and CSS picks one,
 * so the right artwork is there on the first paint and swaps with the rest of the skin.
 */
export default function EraArt({ id, type, label = "", size = 48, children }: { id: string; type?: "file" | "folder"; label?: string; size?: number; children: ReactNode }) {
  const [glyph, plate, hue] = ART[id] ?? (type === "folder" ? ["folder", "folder", 208] : type === "file" || /\.\w{2,4}$/.test(label) ? ["doc", "doc", 212] : ["files", "app", 208]) as [string, string, number];
  return <span className="art" data-plate={plate} data-plain={ART[id] ? undefined : ""} style={{ "--art": `${size}px`, "--hue": hue } as CSSProperties}>
    <span className="art-pixel">{children}</span>
    {plate !== "app" && <svg className="art-plate" viewBox="0 0 48 48" aria-hidden="true"><use href={`#pl-${plate}`}/></svg>}
    <svg className="art-glyph" data-gl={glyph} viewBox="0 0 24 24" aria-hidden="true"><use href={`#gl-${glyph}`}/></svg>
  </span>;
}

/** A small interface symbol: the pixel drawing on the 1984 Mac, a line drawing on everything later. */
export function EraGlyph({ glyph, size, children }: { glyph: string; size: number; children: ReactNode }) {
  return <span className="era-glyph" style={{ width: size, height: size }}>
    <span className="era-glyph-pixel">{children}</span>
    <svg className="era-glyph-line" data-gl={glyph} viewBox="0 0 24 24" aria-hidden="true"><use href={`#gl-${glyph}`}/></svg>
  </span>;
}
