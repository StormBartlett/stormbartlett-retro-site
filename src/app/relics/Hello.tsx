import { useEffect } from "react";
import styles from "./Hello.module.css";

/** One pen stroke, the way the first Mac was introduced. */
const STROKE = "M16 92C40 78 62 44 58 22C55 8 43 16 41 42C39 66 38 88 36 104C41 80 53 65 63 67C75 70 63 98 70 103C77 107 90 95 98 84C112 80 122 71 118 62C113 53 98 61 97 80C96 101 116 108 133 88C152 64 163 32 156 20C149 11 141 32 140 58C139 88 144 108 157 103C167 99 173 88 178 78C193 56 203 32 196 20C189 11 181 32 180 58C179 88 184 108 197 103C208 98 214 86 221 75C227 62 244 57 254 66C266 78 258 104 240 105C223 106 216 89 221 75C230 68 248 81 268 74C278 71 286 66 292 60";

export default function Hello({ onDone }: { onDone: () => void }) {
  useEffect(() => { const timer = setTimeout(onDone, 5200); return () => clearTimeout(timer); }, [onDone]);
  return <div className={styles.hello} aria-hidden="true" data-effect="hello">
    <svg viewBox="0 0 308 122">
      <defs><linearGradient id="hello-ink" x1="0" x2="1"><stop stopColor="#61bb46"/><stop offset=".22" stopColor="#fdb827"/><stop offset=".42" stopColor="#f5821f"/><stop offset=".6" stopColor="#e03a3e"/><stop offset=".8" stopColor="#963d97"/><stop offset="1" stopColor="#009ddc"/></linearGradient></defs>
      <path d={STROKE} pathLength={1} className={styles.shadow}/>
      <path d={STROKE} pathLength={1} className={styles.ink}/>
    </svg>
  </div>;
}
