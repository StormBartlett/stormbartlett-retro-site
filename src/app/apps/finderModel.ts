import { reparentError, type TreeEntry } from "../folderTree";

export type FinderNode = {
  id: string;
  parentId: string | null;
  name: string;
  kind: "folder" | "text";
  content?: string;
  protected?: boolean;
};

export const FINDER_STORAGE_KEY = "storm-finder-v1";
export const ROOT_ID = "disk";
export const MAX_NOTES_LENGTH = 30_000;
export const MAX_VISITOR_ITEMS = 150;

const core = (node: FinderNode): FinderNode => ({ ...node, protected: true });

export const INITIAL_FILES: FinderNode[] = [
  core({ id: ROOT_ID, parentId: null, name: "Storm's files", kind: "folder" }),
  core({ id: "about-file", parentId: ROOT_ID, name: "About.txt", kind: "text", content: "STORM BARTLETT\nSoftware Developer · UNSW\n\nI'm a software engineer focused on AI and agentic systems. I build agents, the tools they use, and the interfaces people use to work with them.\n\nMy work includes AI and search-backed interfaces, React/Next.js product architecture at Noteception, and visualisation for simulation and data-heavy tools.\n\nI care about clear component boundaries, fast interfaces, reliable data flow, tests and documentation.\n\nABOUT THIS SITE\nA personal portfolio built with Next.js, React, TypeScript and Three.js. Projects has my work.\n\nYou can make folders and notes here. They stay in this browser." }),
  core({ id: "skills-file", parentId: ROOT_ID, name: "Skills.txt", kind: "text", content: "AI & AGENTIC SYSTEMS\nAI service integration, transcript and note workflows, indexed search, automated checks for AI answers, and clear links back to sources.\n\nBACK END & DATA\nNode.js/Express, Python/Flask/Django, REST APIs, WebSockets, JWT/OAuth.\nPostgreSQL, MongoDB, SQL, Firebase Firestore, ETL and data pipelines, time-series and IoT telemetry.\n\nFRONT END\nReact, Next.js, TypeScript, JavaScript, HTML, CSS/Sass, Tailwind.\nComponent architecture, responsive and accessible UI, performance profiling, dashboards, search-backed UI, Chrome extensions.\n\nSIMULATION & RESEARCH\nJava parallel genetic algorithms, clustering optimisation, simulation data flows, Rust/WGPU physics simulation, Three.js, Matplotlib, scikit-learn.\n\nENGINEERING PRACTICE\nGit/GitHub, GitHub Actions, Docker, Linux, CI/CD, automated testing, code review, ADRs, documentation, Agile/Scrum." }),
  core({ id: "projects-folder", parentId: ROOT_ID, name: "Projects", kind: "folder" }),
  core({ id: "noteception-folder", parentId: "projects-folder", name: "Noteception", kind: "folder" }),
  core({ id: "noteception-readme", parentId: "noteception-folder", name: "Read me.txt", kind: "text", content: "NOTECEPTION\n\nReact/Next.js product architecture, AI-backed transcript and note workflows, and search-backed interfaces." }),
  core({ id: "sand-project-folder", parentId: "projects-folder", name: "Falling Sand Game", kind: "folder" }),
  core({ id: "sand-readme", parentId: "sand-project-folder", name: "Read me.txt", kind: "text", content: "FALLING SAND GAME\nWorking title · In development\n\nA falling-sand simulation crossed with a mining game, written in Rust. Every pixel is a cell: sand piles, water flows, lava ignites wood and steam rises when water and lava meet.\n\nThe simulation runs on the GPU in compute shaders. They update millions of cells per frame, where a CPU manages thousands. The mining layer sits on top: tunnels collapse, fluids drain into what you dig, and ore veins react to heat and pressure." }),
  core({ id: "portfolio-project-folder", parentId: "projects-folder", name: "This Portfolio", kind: "folder" }),
  core({ id: "portfolio-readme", parentId: "portfolio-project-folder", name: "Read me.txt", kind: "text", content: "THIS PORTFOLIO\n\nNext.js · React · TypeScript · Three.js\n\nA desktop inside a 3D computer, with windows, files, a terminal and a TipTap/ProseMirror editor with custom Vim behaviour. The desk is drawn by a Rust renderer on WebGPU.\n\nFiles you make here are stored in your browser." }),
  core({ id: "notes-folder", parentId: ROOT_ID, name: "Notes", kind: "folder" }),
  core({ id: "notes-welcome", parentId: "notes-folder", name: "Start here.txt", kind: "text", content: "NOTES\n\nUse + Note or + Folder to start.\n\nClick an item to select it. Double-click to open; on a touch screen, just tap. Enter opens the selected item, and Delete removes visitor-created items.\n\nNotes save automatically in this browser and aren't sent anywhere. Clearing site data removes them.\n\nThe original portfolio files are read-only." }),
];

export function validName(name: string): boolean {
  return name.length > 0 && name.length <= 64 && name === name.trim() && !/[\\/\u0000-\u001f\u007f]/.test(name) && name !== "." && name !== "..";
}

export function descendants(nodes: FinderNode[], parentId: string): FinderNode[] {
  const result: FinderNode[] = [];
  const parents = new Set([parentId]);
  for (let round = 0; round < nodes.length; round++) {
    let changed = false;
    for (const node of nodes) {
      if (node.parentId && parents.has(node.parentId) && !parents.has(node.id)) {
        parents.add(node.id);
        result.push(node);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return result;
}

/** Folders of an older version. What visitors kept in them moves to Notes. */
const RETIRED_FOLDERS = new Set(["playground-folder", "games-folder"]);

/** Persist only visitor content; a stored payload can never replace portfolio files. */
export function restoreFiles(raw: string | null): { nodes: FinderNode[]; recovered: boolean } {
  const fallback = { nodes: [...INITIAL_FILES], recovered: raw !== null };
  if (raw === null) return fallback;
  try {
    if (raw.length > 4_700_000) return fallback;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object" || !("version" in data) || (data.version !== 1 && data.version !== 2) || !("nodes" in data) || !Array.isArray(data.nodes) || data.nodes.length > MAX_VISITOR_ITEMS) return fallback;
    const visitors: FinderNode[] = [];
    const usedIds = new Set(INITIAL_FILES.map(node => node.id));
    for (const item of data.nodes as unknown[]) {
      if (!item || typeof item !== "object") return fallback;
      const node = item as Record<string, unknown>;
      if (typeof node.id !== "string" || !/^visitor-[a-zA-Z0-9-]{1,90}$/.test(node.id) || usedIds.has(node.id) || typeof node.parentId !== "string" || typeof node.name !== "string" || !validName(node.name) || (node.kind !== "folder" && node.kind !== "text")) return fallback;
      if (node.kind === "text" && (typeof node.content !== "string" || node.content.length > MAX_NOTES_LENGTH)) return fallback;
      usedIds.add(node.id);
      visitors.push({ id: node.id, parentId: node.parentId, name: node.name, kind: node.kind, ...(node.kind === "text" ? { content: node.content as string } : {}) });
    }
    const all = [...INITIAL_FILES.map(node=>({...node})), ...visitors];
    if(data.version===2){
      if(!("placements" in data)||!Array.isArray(data.placements)||data.placements.length>MAX_VISITOR_ITEMS)return fallback;
      const moved=new Set<string>();
      for(const value of data.placements){
        if(!value||typeof value!=="object")return fallback;
        const placement=value as Record<string,unknown>;
        if(typeof placement.id!=="string"||typeof placement.parentId!=="string"||moved.has(placement.id)||placement.id===ROOT_ID)return fallback;
        moved.add(placement.id);
        // A file or folder that the site no longer has: nothing to move.
        const node=all.find(node=>node.id===placement.id&&node.protected);
        if(node&&!RETIRED_FOLDERS.has(placement.parentId))node.parentId=placement.parentId;
      }
    }
    for (const node of visitors) if (RETIRED_FOLDERS.has(node.parentId!)) {
      const own = node.name, taken = new Set(all.filter(other => other.parentId === "notes-folder").map(other => other.name.toLowerCase()));
      for (let n = 2; taken.has(node.name.toLowerCase()); n++) node.name = `${n} ${own}`.slice(0, 64).trim();
      node.parentId = "notes-folder";
    }
    const byId = new Map(all.map(node => [node.id, node]));
    const names = new Set<string>();
    for (const node of all) {
      const nameKey = `${node.parentId}\0${node.name.toLowerCase()}`;
      if (names.has(nameKey)) return fallback;
      names.add(nameKey);
    }
    for (const node of all.filter(node=>node.id!==ROOT_ID)) {
      let parent = byId.get(node.parentId!);
      const seen = new Set([node.id]);
      while (parent && parent.id !== ROOT_ID) {
        if (parent.kind !== "folder" || seen.has(parent.id)) return fallback;
        seen.add(parent.id);
        parent = byId.get(parent.parentId!);
      }
      if (!parent) return fallback;
    }
    // Older saves may nest deeper than today's limit. Keep those notes; moves enforce the limit.
    return { nodes: all, recovered: false };
  } catch {
    return fallback;
  }
}

export function serializeFiles(nodes: FinderNode[]): string {
  const canonical=new Map(INITIAL_FILES.map(node=>[node.id,node.parentId]));
  return JSON.stringify({ version: 2, nodes: nodes.filter(node => !node.protected), placements:nodes.filter(node=>node.protected&&node.id!==ROOT_ID&&canonical.get(node.id)!==node.parentId).map(node=>({id:node.id,parentId:node.parentId})) });
}

export function uniqueName(nodes: FinderNode[], parentId: string, kind: "folder" | "text"): string {
  const base = kind === "folder" ? "Untitled folder" : "Untitled";
  const extension = kind === "text" ? ".txt" : "";
  const names = new Set(nodes.filter(node => node.parentId === parentId).map(node => node.name.toLowerCase()));
  for (let count = 1; ; count++) {
    const name = `${base}${count === 1 ? "" : ` ${count}`}${extension}`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

export function removeVisitorNode(nodes: FinderNode[], id: string): FinderNode[] {
  const node = nodes.find(item => item.id === id);
  if (!node || node.protected) return nodes;
  const children=descendants(nodes,id);
  if(children.some(node=>node.protected))return nodes;
  const removed = new Set([id, ...children.map(item => item.id)]);
  return nodes.filter(item => !removed.has(item.id));
}

export function finderTree(nodes: FinderNode[]): TreeEntry[] {
  return nodes.map(node=>({id:node.id,parentId:node.parentId,folder:node.kind==="folder"}));
}
export function finderMoveError(nodes: FinderNode[],id:string,parentId:string):string|null {
  const invalid=reparentError(finderTree(nodes),[id],parentId);if(invalid)return invalid;
  const node=nodes.find(node=>node.id===id)!;
  if(nodes.some(other=>other.id!==id&&other.parentId===parentId&&other.name.toLowerCase()===node.name.toLowerCase()))return "An item here already has that name.";
  return null;
}
export function moveFinderNode(nodes:FinderNode[],id:string,parentId:string):FinderNode[]{
  return finderMoveError(nodes,id,parentId)?nodes:nodes.map(node=>node.id===id?{...node,parentId}:node);
}
