"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { findEgg, foundEggs } from "../eggs";
import { era } from "../eras";
import type { HardwareId } from "../hardwareProfiles";
import { SHOW_SAVER_EVENT } from "../relics/events";
import { travelTo } from "../travel";
import { cowsay, eraForYear, fastfetch, nvidiaSmi, relicList, sudo } from "./terminalEggs";
import { Train, VimTrap } from "./TerminalToys";
import styles from "./TerminalApp.module.css";
import toys from "./TerminalToys.module.css";

type TerminalAppProps = { onOpenApp?: (id: string) => void };
type VirtualFile = { kind: "file"; text: string; appId?: string };
type VirtualDirectory = { kind: "directory"; children: Record<string, VirtualNode> };
type VirtualNode = VirtualFile | VirtualDirectory;
type Entry = { id: number; command?: string; path?: string; output: string; tone?: "error" | "success" | "matrix"; toy?: "train" | "drawing" };

const HOME = "/home/storm";
const COMMANDS = ["help", "ls", "pwd", "cd", "cat", "open", "clear", "history", "whoami", "date", "echo", "matrix", "fastfetch", "timetravel", "eggs", "coffee", "screensaver"];
const APPS: Record<string, string> = {
  "pixel-studio": "Pixel editor",
  "project-tasks": "Current work",
  finder: "Files and folders",
  "focus-timer": "Focus timer",
  "sound-lab": "Music sequencer",
  snake: "Snake",
  postcards: "Postcard editor",
  games: "Games folder",
  "star-patrol": "Real-time strategy",
  "balloon-bastion": "Tower defence",
  mossblade: "Sword adventure",
  preferences: "Desktop settings",
  playground: "All apps",
  about: "About.txt",
  skills: "Skills.txt",
  projects: "Projects folder",
  calculator: "Calculator",
  "falling-sand": "Falling sand simulation",
  activity: "Activity monitor",
  todo: "To-do list",
  relics: "Easter eggs found",
};
const APP_ALIASES: Record<string, string> = {
  paint: "pixel-studio", tasks: "project-tasks", files: "finder", timer: "focus-timer",
  sounds: "sound-lab", settings: "preferences",
  guestbook: "postcards",
};
const file = (text: string): VirtualFile => ({ kind: "file", text });
const directory = (children: Record<string, VirtualNode>): VirtualDirectory => ({ kind: "directory", children });
const FILESYSTEM = directory({
  home: directory({
    storm: directory({
      "about.txt": file("Hi, I'm Storm Bartlett, a software engineer focused on AI and agentic systems. I build agents, the tools they use, and the interfaces people use to work with them.\n\nMy work includes AI and search-backed interfaces, React/Next.js product architecture at NoteTime, and visualisation for simulation and data-heavy tools.\n\nI care about clear component boundaries, fast UI, reliable data flow, tests and documentation."),
      "skills.txt": file("AI & AGENTIC SYSTEMS\nAI service integration, transcript/note workflows, indexed search, evaluation harnesses, regression suites.\n\nBACK END & DATA\nNode.js/Express · Python/Flask/Django · REST · WebSockets · JWT/OAuth\nPostgreSQL · MongoDB · SQL · Firebase Firestore · ETL · IoT telemetry\n\nFRONT END\nReact · Next.js · TypeScript · JavaScript · HTML · CSS/Sass · Tailwind\nResponsive and accessible UI, component architecture, dashboards, search-backed interfaces, Chrome extensions.\n\nSIMULATION & ENGINEERING\nJava · Rust/WGPU · Three.js · Matplotlib · scikit-learn\nGit/GitHub · GitHub Actions · Docker · Linux · CI/CD · automated testing"),
      "projects.txt": file("NoteTime\nReact/Next.js product architecture and transcript/note workflows.\nhttps://notetime.ai\n\nFalling Sand Game (working title)\nAn in-development Rust simulation crossed with a mining game. GPU compute shaders update the pixel world in parallel.\n\nExplore: cd projects, then ls.\nTry the browser simulation: open falling-sand"),
      "contact.txt": file("GitHub: https://github.com/stormbartlett\nLinkedIn: https://www.linkedin.com/in/stormbartlett/\nYouTube: https://www.youtube.com/@stormbartlett64"),
      "readme.txt": file("A simulated, read-only filesystem in your browser. It does not run a shell or read your computer's files.\n\ncat about\ncd projects\nopen pixel-studio\nls -a\n\nTab completes commands, paths and app names. Up/down recall your commands. Ctrl+L clears the screen."),
      projects: directory({
        "notetime.txt": file("NOTETIME\n\nStorm's work includes React/Next.js product architecture, AI service integration, and transcript/note workflows.\n\nTry it at https://notetime.ai."),
        "falling-sand.txt": file("FALLING SAND GAME · WORKING TITLE\nStatus: In development, not yet announced.\n\nA falling-sand simulation crossed with a mining game, written in Rust. Sand piles, water flows, lava ignites wood, and steam rises when water and lava meet.\n\nGPU compute shaders update millions of cells in parallel. Tunnels collapse, fluids drain into what you dig, and ore veins react to heat and pressure.\n\nThe desktop also has a browser sand toy: open falling-sand"),
        portfolio: directory({
          "stack.txt": file("THIS SITE\n\nNext.js · React · TypeScript · Three.js\nTipTap/ProseMirror editor with custom Vim behaviour.\nInteractive falling-sand simulation."),
        }),
      }),
      apps: directory(Object.fromEntries(Object.entries(APPS).map(([id, description]) => [
        `${id}.app`, { kind: "file", text: `${id}\n${description}\n\nLaunch with: open ${id}`, appId: id } satisfies VirtualFile,
      ]))),
      ".secrets.txt": file("UNDOCUMENTED COMMANDS\n\nmatrix\nsudo make me a sandwich\ntimetravel 1984\neggs"),
    }),
  }),
});
const WELCOME: Entry = {
  id: 0,
  output: "Type help for a list of commands.",
};

function resolvePath(value: string, cwd: string): string {
  const expanded = value === "~" || value.startsWith("~/") ? HOME + value.slice(1) : value;
  const segments = (expanded.startsWith("/") ? expanded : `${cwd}/${expanded}`).split("/");
  const path: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === ".") continue;
    if (segment === "..") path.pop();
    else path.push(segment);
  }
  return `/${path.join("/")}`;
}

function getNode(path: string): VirtualNode | undefined {
  let node: VirtualNode = FILESYSTEM;
  for (const segment of path.split("/").filter(Boolean)) {
    if (node.kind !== "directory") return;
    const child: VirtualNode | undefined = Object.prototype.hasOwnProperty.call(node.children, segment) ? node.children[segment] : undefined;
    if (!child) return;
    node = child;
  }
  return node;
}

function shortPath(path: string) {
  return path === HOME ? "~" : path.startsWith(`${HOME}/`) ? `~${path.slice(HOME.length)}` : path;
}

function tokenize(value: string): string[] | null {
  const parts: string[] = [];
  let token = "";
  let quote = "";
  let started = false;
  for (const character of value) {
    if (quote) {
      if (character === quote) quote = "";
      else token += character;
      started = true;
    } else if (character === "'" || character === '"') {
      quote = character;
      started = true;
    } else if (/\s/.test(character)) {
      if (started) parts.push(token);
      token = "";
      started = false;
    } else {
      token += character;
      started = true;
    }
  }
  if (quote) return null;
  if (started) parts.push(token);
  return parts;
}

function completionCandidates(command: string, cwd: string) {
  const matches = /^(.*?)([^\s]*)$/.exec(command);
  if (!matches) return { prefix: "", candidates: [] as string[] };
  const [, prefix, fragment] = matches;
  if (!prefix) return { prefix, candidates: COMMANDS.filter((item) => item.startsWith(fragment)) };
  const verb = command.trimStart().split(/\s+/)[0];
  if (verb === "open" && !fragment.includes("/")) {
    return { prefix, candidates: Object.keys(APPS).filter((item) => item.startsWith(fragment)) };
  }
  if (verb !== "ls" && verb !== "cd" && verb !== "cat" && verb !== "open") return { prefix, candidates: [] };
  const slash = fragment.lastIndexOf("/");
  const folder = slash >= 0 ? fragment.slice(0, slash + 1) : "";
  const partial = fragment.slice(slash + 1);
  const node = getNode(resolvePath(folder || ".", cwd));
  if (!node || node.kind !== "directory") return { prefix, candidates: [] };
  return {
    prefix,
    candidates: Object.entries(node.children)
      .filter(([name, child]) => name.startsWith(partial) && (!name.startsWith(".") || partial.startsWith(".")) && (verb !== "cd" || child.kind === "directory"))
      .map(([name, child]) => `${folder}${name}${child.kind === "directory" ? "/" : ""}`),
  };
}

export default function TerminalApp({ onOpenApp }: TerminalAppProps) {
  const inputId = useId();
  const hintId = useId();
  const [entries, setEntries] = useState<Entry[]>([WELCOME]);
  const [command, setCommand] = useState("");
  const [cwd, setCwd] = useState(HOME);
  const [previousCwd, setPreviousCwd] = useState(HOME);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [completionHint, setCompletionHint] = useState("");
  const [vim, setVim] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    const output = outputRef.current;
    if (output) output.scrollTop = output.scrollHeight;
  }, [entries]);

  const execute = (raw: string) => {
    if (!raw.trim()) return;
    const words = tokenize(raw);
    const invocation = raw.trim();
    let output = "";
    let tone: Entry["tone"];
    let toy: Entry["toy"];
    setHistory((items) => [...items.slice(-99), invocation]);
    setHistoryIndex(null);
    setDraft("");
    setCommand("");
    setCompletionHint("");

    const fail = (message: string) => { output = message; tone = "error"; };
    if (!words) fail("Unclosed quote. Close it and try again.");
    else {
      const [verb, ...args] = words;
      switch (verb) {
        case "help":
          output = "help              Show this list\nls [path]         List files (-a shows hidden files)\npwd               Show the current folder\ncd [folder]       Change folder (.. / ~ / -)\ncat <file>        Show a file: about, skills, projects\nopen [app]        Open an app\nhistory           Show earlier commands\nclear             Clear the screen\nwhoami            About the owner\ndate              Show the date\necho <text>       Print text\n\nTab completes. ↑/↓ recall. Ctrl+L clears.";
          break;
        case "pwd": output = cwd; break;
        case "ls": {
          const showHidden = args.includes("-a");
          const paths = args.filter((arg) => arg !== "-a");
          if (paths.length > 1) { fail("Usage: ls [-a] [path]"); break; }
          const path = resolvePath(paths[0] || ".", cwd);
          const node = getNode(path);
          if (!node) fail(`ls: no such file or folder: ${paths[0]}`);
          else if (node.kind === "file") output = path.split("/").pop() || path;
          else output = Object.entries(node.children)
            .filter(([name]) => showHidden || !name.startsWith("."))
            .map(([name, child]) => `${child.kind === "directory" ? "▸ " : "  "}${name}${child.kind === "directory" ? "/" : ""}`)
            .join("\n") || "(empty folder)";
          break;
        }
        case "cd": {
          if (args.length > 1) { fail("Usage: cd [folder]"); break; }
          const path = args[0] === "-" ? previousCwd : resolvePath(args[0] || "~", cwd);
          const node = getNode(path);
          if (!node) fail(`cd: no such folder: ${args[0]}`);
          else if (node.kind !== "directory") fail(`cd: not a folder: ${args[0]}`);
          else { setPreviousCwd(cwd); setCwd(path); output = shortPath(path); }
          break;
        }
        case "cat": {
          if (!args.length) { fail("Usage: cat <file> · try cat about"); break; }
          const results = args.map((name) => {
            const path = resolvePath(name, cwd);
            let node = getNode(path);
            const textAlias = getNode(`${path}.txt`);
            if ((!node || node.kind === "directory") && textAlias?.kind === "file") node = textAlias;
            if (!node) { tone = "error"; return `cat: no such file: ${name}`; }
            if (node.kind === "directory") { tone = "error"; return `cat: ${name} is a folder. Try ls ${name}`; }
            return node.text;
          });
          output = results.join("\n\n");
          break;
        }
        case "open": {
          if (!args.length) {
            output = `DESKTOP APPLICATIONS\n\n${Object.entries(APPS).map(([id, description]) => `${id}\n  ${description}`).join("\n")}\n\nUsage: open <app> · Tab completes app names.`;
            break;
          }
          if (args.length > 1) { fail("Usage: open <app>"); break; }
          const node = getNode(resolvePath(args[0], cwd));
          const app = node?.kind === "file" && node.appId ? node.appId : APP_ALIASES[args[0]] || args[0];
          if (!Object.prototype.hasOwnProperty.call(APPS, app)) fail(`open: unknown app: ${args[0]}\nType open to list the available apps.`);
          else if (!onOpenApp) fail("Apps cannot be opened here.");
          else {
            try { onOpenApp(app); output = `Opening ${app}…`; tone = "success"; }
            catch { fail(`Could not open ${app}. Try its desktop icon.`); }
          }
          break;
        }
        case "clear": setEntries([]); return;
        case "history": output = [...history, invocation].map((item, index) => `${String(index + 1).padStart(3, " ")}  ${item}`).join("\n"); break;
        case "whoami": output = "Storm Bartlett\nSoftware engineer focused on AI and agentic systems.\n\nYou are logged in as guest."; break;
        case "date": output = new Date().toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" }); break;
        case "echo": output = args.join(" "); break;
        case "matrix":
          output = "01  10   01  11   00  10\n  11  00   10  01  10\n10   01  11   00  01  11\n  01  10   01  11  00\n\nWake up, visitor.";
          tone = "matrix";
          break;
        case "sudo":
          if (args.join(" ").toLowerCase() === "make me a sandwich") {
            output = "    ___________\n   /___________\\\n   | lettuce   |\n   |  cheese   |\n   \\___________/\n\nOkay.";
            tone = "success"; findEgg("sandwich");
          } else if (sudo(args)) output = sudo(args)!;
          else fail("sudo: permission denied.");
          break;
        case "make": output = args.join(" ").toLowerCase() === "me a sandwich" ? "What? Make it yourself." : "make: no rule to make that."; break;
        case "neofetch": case "fastfetch":
          output = fastfetch(era(document.documentElement.dataset.era as HardwareId), { width: window.innerWidth, height: window.innerHeight, threads: navigator.hardwareConcurrency, uptime: performance.now() }); toy = "drawing";
          findEgg("fastfetch"); break;
        case "nvidia-smi": output = nvidiaSmi(); toy = "drawing"; findEgg("smi"); break;
        case "cowsay": output = cowsay(args.join(" ")); toy = "drawing"; findEgg("cow"); break;
        case "sl": output = ""; toy = "train"; findEgg("train"); break;
        case "vi": case "vim": case "nvim": case "emacs":
          output = verb === "emacs" ? "emacs is not installed. Opening vim." : "Opening vim.";
          setVim(true); break;
        case "timetravel": case "travel": {
          const target = eraForYear(args[0] ?? "");
          if (!target) { fail("Usage: timetravel <year>\nAny year from 1 to 9999. Try 1984, 2001, 2026 or 2029."); break; }
          const place = era(target.id), here = document.documentElement.dataset.era === target.id;
          output = here ? `You are already in ${place.year}.` : `Going to ${place.year}: ${place.name}.`;
          if (!here) { tone = "success"; travelTo(target.id); findEgg("timetravel"); }
          break;
        }
        case "eggs": case "relics": output = relicList(foundEggs()); break;
        case "coffee":
          window.dispatchEvent(new Event("storm-coffee"));
          output = "      ( (\n       ) )\n    ........\n    |      |]\n    \\      /\n     `----'\n\nA cup is on the 3D desk.";
          tone = "success"; break;
        case "screensaver": window.dispatchEvent(new Event(SHOW_SAVER_EVENT)); output = "Move the mouse or press a key to stop it."; break;
        case "xyzzy": output = "Nothing happens."; findEgg("xyzzy"); break;
        case "exit": output = "Close the window to end the session."; break;
        default: fail(`${verb}: command not found.\nType help for a list of commands.`);
      }
    }
    const entry: Entry = { id: nextId.current++, command: invocation, path: shortPath(cwd), output, tone, toy };
    setEntries((items) => [...items.slice(-149), entry]);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    execute(command);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (!history.length) return;
      event.preventDefault();
      setCompletionHint("");
      if (event.key === "ArrowUp") {
        if (historyIndex === null) setDraft(command);
        const index = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
        setHistoryIndex(index);
        setCommand(history[index]);
      } else if (historyIndex !== null) {
        const index = historyIndex + 1;
        setHistoryIndex(index >= history.length ? null : index);
        setCommand(index >= history.length ? draft : history[index]);
      }
    } else if (event.key === "Tab" && !event.shiftKey) {
      const { prefix, candidates } = completionCandidates(command, cwd);
      if (!candidates.length) { setCompletionHint("No completions. Shift+Tab moves out of the command field."); return; }
      event.preventDefault();
      const common = candidates.reduce((result, item) => {
        let index = 0;
        while (index < result.length && result[index] === item[index]) index++;
        return result.slice(0, index);
      });
      setCommand(prefix + common + (candidates.length === 1 && !common.endsWith("/") ? " " : ""));
      setCompletionHint(candidates.length > 1 ? candidates.join("   ") : "");
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l") {
      event.preventDefault();
      setEntries([]);
      setCompletionHint("");
    } else if (event.key === "Escape") {
      setCommand("");
      setCompletionHint("");
      setHistoryIndex(null);
    }
  };

  // Leaving Vim gives the keyboard back to the prompt it came from.
  const inVim = useRef(false);
  useEffect(() => { if (inVim.current && !vim) inputRef.current?.focus({ preventScroll: true }); inVim.current = vim; }, [vim]);
  const leaveVim = () => {
    setVim(false); findEgg("vim");
    setEntries((items) => [...items, { id: nextId.current++, output: "Vim closed.", tone: "success" }]);
  };

  return (
    <section className={styles.terminal} aria-label="Simulated terminal">
      <div className={styles.statusBar}>
        <span className={styles.sessionInfo}>guest@storm-os</span>
      </div>
      {vim ? <VimTrap onExit={leaveVim}/> : <><div className={styles.output} ref={outputRef} role="log" aria-label="Terminal output" aria-live="polite" aria-relevant="additions" tabIndex={0}>
        {entries.map((entry) => (
          <div className={styles.entry} key={entry.id}>
            {entry.command !== undefined && (
              <div className={styles.previousCommand}><span className={styles.path}>{entry.path}</span><span className={styles.prompt} aria-hidden="true">$</span><span>{entry.command}</span></div>
            )}
            {entry.output && <pre className={`${styles.result} ${entry.toy === "drawing" ? toys.drawing : ""} ${entry.tone ? styles[entry.tone] : ""}`}>{entry.output}</pre>}
            {entry.toy === "train" && <Train/>}
          </div>
        ))}
      </div>
      <div className={styles.inputArea}>
        <div className={styles.currentPath}>{shortPath(cwd)}</div>
        <form className={styles.commandForm} onSubmit={submit}>
          <label className={styles.prompt} htmlFor={inputId}>$<span className={styles.srOnly}>Terminal command</span></label>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.commandInput}
            value={command}
            onChange={(event) => { setCommand(event.target.value); setHistoryIndex(null); setCompletionHint(""); }}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            aria-describedby={hintId}
            placeholder="Type a command…"
          />
          <button className={styles.runButton} type="submit" aria-label="Run local command">↵</button>
        </form>
        <div id={hintId} className={styles.hint} aria-live="polite">{completionHint}</div>
        <div className={styles.shortcuts} aria-label="Try a terminal command">
          {["help", "ls", "cat about", "open finder"].map((item) => (
            <button type="button" key={item} onClick={() => { execute(item); }}>{item}</button>
          ))}
        </div>
      </div></>}
    </section>
  );
}
