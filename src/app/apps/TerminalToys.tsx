import { useEffect, useRef, useState, type FormEvent } from "react";
import { prefersReducedMotion } from "../eras/motion";
import { train, vimCommand, type VimState } from "./terminalEggs";
import styles from "./TerminalToys.module.css";

const COLUMNS = 46;

/** sl: crosses the terminal once, right to left, then leaves a line behind. */
export function Train() {
  const [step, setStep] = useState(() => prefersReducedMotion() ? -1 : 0);
  useEffect(() => {
    if (step < 0) return;
    const timer = setTimeout(() => setStep(step > 46 ? -2 : step + 1), 85);
    return () => clearTimeout(timer);
  }, [step]);
  if (step === -2) return <p className={styles.after}>Did you mean ls?</p>;
  return <div className={styles.track} role="img" aria-label="A steam locomotive crosses the terminal">
    <pre className={styles.train} style={{ transform: step < 0 ? undefined : `translateX(calc(${100 - step / 46 * 100}cqw - ${step / 46 * COLUMNS}ch))` }}>{train(Math.max(0, step))}</pre>
  </div>;
}

/**
 * Vim that does not want you to go. It is only a joke while it is easy to leave: Ctrl+C always
 * works, so does the button, and Tab moves on through the page as normal.
 */
export function VimTrap({ onExit }: { onExit: () => void }) {
  const [state, setState] = useState<VimState>({ attempts: 0, message: "Type :q to quit.", done: false });
  const [line, setLine] = useState(":");
  const input = useRef<HTMLInputElement>(null), exit = useRef(onExit);
  useEffect(() => { exit.current = onExit; }, [onExit]);
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (!state.done) return;
    const timer = setTimeout(() => exit.current(), 700);
    return () => clearTimeout(timer);
  }, [state.done]);
  const submit = (event: FormEvent) => { event.preventDefault(); setState(vimCommand(state, line)); setLine(":"); };
  return <form className={styles.vim} onSubmit={submit} aria-label="Vim, simulated">
    <pre aria-hidden="true">{"~\n~\n~            VIM - Vi IMproved\n~\n~         version 9.1 \n~\n~  type  :q<Enter>       to exit\n~  type  :help<Enter>    for help\n~\n~"}</pre>
    <p className={styles.message} role="status">{state.message}</p>
    <div className={styles.command}>
      <input ref={input} value={line} aria-label="Vim command" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={state.done}
        onChange={event => setLine(event.target.value)}
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === "Escape") setLine(":");
          if (event.ctrlKey && event.key.toLowerCase() === "c") { event.preventDefault(); exit.current(); }
        }}/>
      <button type="button" onClick={() => exit.current()}>^C</button>
    </div>
  </form>;
}
