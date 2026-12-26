"use client";

import { Fragment, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { era } from "../eras";
import { isDark, setDark } from "../eras/theme";
import type { HardwareId } from "../hardwareProfiles";
import { travelTo } from "../travel";
import { INITIAL_FILES } from "./finderModel";
import { eraForYear, fastfetch } from "./terminalCommands";
import styles from "./TerminalApp.module.css";

type TerminalAppProps = { onOpenApp?: (id: string) => void };
type VirtualFile = { kind: "file"; text: string };
type VirtualDirectory = { kind: "directory"; children: Record<string, VirtualNode> };
type VirtualNode = VirtualFile | VirtualDirectory;
type Entry = { id: number; command?: string; path?: string; output: string; tone?: "error" | "success"; /** Keeps its lines whole and scrolls sideways. */ drawing?: boolean };

const HOME = "/home/storm";
const HELP = `about               Who Storm is
skills              What Storm works with
projects            What Storm builds
contact             GitHub, LinkedIn, YouTube
open <window>       Open a window
ls [folder]         List files
cd [folder]         Change folder
cat <file>          Show a file
theme [light|dark]  Change the colours
fastfetch           The computers on the desk
clear               Clear the screen

Tab completes. ↑ and ↓ recall.`;
const COMMANDS = ["help", ...HELP.split("\n\n")[0].split("\n").map(line => line.split(" ")[0])];
/** What `open` takes: the name a visitor types, and the window it opens. */
const WINDOWS: Record<string, string> = { about: "about-portfolio", projects: "projects", "project-manager": "project-tasks", "skills.txt": "skills", "skill.md": "skills-md", files: "finder", settings: "preferences", trash: "bin" };
const file = (text: string): VirtualFile => ({ kind: "file", text });
const portfolio = (id: string) => file(INITIAL_FILES.find(node => node.id === id)?.content ?? "");
const directory = (children: Record<string, VirtualNode>): VirtualDirectory => ({ kind: "directory", children });
const PROJECTS = { "noteception.txt": portfolio("noteception-readme"), "falling-sand.txt": portfolio("sand-readme"), "portfolio.txt": portfolio("portfolio-readme") };
const FILES = {
  "about.txt": portfolio("about-file"),
  "skills.txt": portfolio("skills-file"),
  "contact.txt": file("GitHub    https://github.com/stormbartlett\nLinkedIn  https://www.linkedin.com/in/stormbartlett/\nYouTube   https://www.youtube.com/@stormbartlett64"),
};
const FILESYSTEM = directory({ home: directory({ storm: directory({ ...FILES, projects: directory(PROJECTS) }) }) });
const WELCOME: Entry = { id: 0, output: "Type help for a list of commands." };
/** Addresses in the output can be followed. */
const linked = (text: string) => text.split(/(https:\/\/\S*[\w/])/).map((part, i) => i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : <Fragment key={i}>{part}</Fragment>);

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
    return { prefix, candidates: Object.keys(WINDOWS).filter((item) => item.startsWith(fragment)) };
  }
  if (verb === "theme") return { prefix, candidates: ["light", "dark"].filter((item) => item.startsWith(fragment)) };
  if (verb !== "ls" && verb !== "cd" && verb !== "cat") return { prefix, candidates: [] };
  const slash = fragment.lastIndexOf("/");
  const folder = slash >= 0 ? fragment.slice(0, slash + 1) : "";
  const partial = fragment.slice(slash + 1);
  const node = getNode(resolvePath(folder || ".", cwd));
  if (!node || node.kind !== "directory") return { prefix, candidates: [] };
  return {
    prefix,
    candidates: Object.entries(node.children)
      .filter(([name, child]) => name.startsWith(partial) && (verb !== "cd" || child.kind === "directory"))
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
    let drawing = false;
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
        case "help": output = HELP; break;
        case "about": case "whoami": output = FILES["about.txt"].text; break;
        case "skills": output = FILES["skills.txt"].text; break;
        case "projects": output = Object.values(PROJECTS).map(({ text }) => text).join("\n\n\n"); break;
        case "contact": output = FILES["contact.txt"].text; break;
        case "ls": {
          if (args.length > 1) { fail("Usage: ls [folder]"); break; }
          const path = resolvePath(args[0] || ".", cwd);
          const node = getNode(path);
          if (!node) fail(`ls: no such file or folder: ${args[0]}`);
          else if (node.kind === "file") output = path.split("/").pop() || path;
          else output = Object.entries(node.children).map(([name, child]) => `${name}${child.kind === "directory" ? "/" : ""}`).join("\n");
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
          if (args.length !== 1) { fail(`Usage: open <window>\n${Object.keys(WINDOWS).join(", ")}`); break; }
          const name = args[0].toLowerCase();
          if (!Object.hasOwn(WINDOWS, name)) fail(`open: no window named ${args[0]}.\nTry ${Object.keys(WINDOWS).join(", ")}.`);
          else if (!onOpenApp) fail("Windows cannot be opened here.");
          else { onOpenApp(WINDOWS[name]); output = `Opened ${name}.`; tone = "success"; }
          break;
        }
        case "theme": {
          const dark = args.length ? args[0] === "dark" : !isDark();
          if (args.length > 1 || args[0] && !/^(light|dark)$/.test(args[0])) { fail("Usage: theme [light|dark]"); break; }
          setDark((document.documentElement.dataset.era ?? "rgb") as HardwareId, dark);
          output = `${dark ? "Dark" : "Light"} mode is on.`; tone = "success"; break;
        }
        case "clear": setEntries([]); return;
        case "neofetch": case "fastfetch":
          output = fastfetch(era(document.documentElement.dataset.era as HardwareId), { width: window.innerWidth, height: window.innerHeight, threads: navigator.hardwareConcurrency, uptime: performance.now() }); drawing = true; break;
        case "timetravel": case "travel": {
          const target = eraForYear(args[0] ?? "");
          if (!target) { fail("Usage: timetravel <year>\nAny year from 1 to 9999. Try 1984, 2001, 2026 or 2029."); break; }
          const place = era(target.id), here = document.documentElement.dataset.era === target.id;
          output = here ? `You are already in ${place.year}.` : `Going to ${place.year}: ${place.name}.`;
          if (!here) { tone = "success"; travelTo(target.id); }
          break;
        }
        default: fail(`${verb}: command not found.\nType help for a list of commands.`);
      }
    }
    const entry: Entry = { id: nextId.current++, command: invocation, path: shortPath(cwd), output, tone, drawing };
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

  return (
    <section className={styles.terminal} aria-label="Terminal">
      <div className={styles.output} ref={outputRef} role="log" aria-label="Terminal output" aria-live="polite" aria-relevant="additions" tabIndex={0}>
        {entries.map((entry) => (
          <div className={styles.entry} key={entry.id}>
            {entry.command !== undefined && (
              <div className={styles.previousCommand}><span className={styles.path}>{entry.path}</span><span className={styles.prompt} aria-hidden="true">$</span><span>{entry.command}</span></div>
            )}
            {entry.output && <pre className={`${styles.result} ${entry.drawing ? styles.drawing : ""} ${entry.tone ? styles[entry.tone] : ""}`}>{linked(entry.output)}</pre>}
          </div>
        ))}
      </div>
      <div className={styles.inputArea}>
        <form className={styles.commandForm} onSubmit={submit}>
          <label className={styles.prompt} htmlFor={inputId}>{cwd !== HOME && <span className={styles.path}>{shortPath(cwd)} </span>}$<span className={styles.srOnly}>Terminal command</span></label>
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
          {["help", "about", "skills", "projects", "contact"].map((item) => (
            <button type="button" key={item} onClick={() => { execute(item); }}>{item}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
