import type { HardwareId } from "./hardwareProfiles";
import styles from "./HardwareGallery.module.css";

const computers = [
  ["classic", "Classic", "M4 2h16v17H4z M7 5h10v8H7z M13 16h4 M6 21h12"],
  ["laptop", "Laptop", "M4 4h16v12H4z M4 16l-3 4h22l-3-4 M10 18h4"],
  ["rgb", "Workstation", "M1 5h13v11H1z M7 16v3 M4 19h7 M17 3h6v17h-6z M20 7h.1 M20 10h.1"],
] as const;

export function DeskControls({ current, busy, unavailable, select, reset }: {
  current: HardwareId;
  busy: boolean;
  unavailable: HardwareId[];
  select: (id: HardwareId) => void;
  reset: () => void;
}) {
  return <div className={styles.deskShelf}>
    <nav className={styles.selector} aria-label="Choose a computer">
      {computers.map(([id, name, path]) => <button key={id} type="button"
        title={current === id ? "Recenter and reset desk" : undefined} aria-pressed={current === id} disabled={busy || unavailable.includes(id)}
        onClick={() => {if (id !== current) select(id); else reset();}}>
        <svg viewBox="0 0 24 24" aria-hidden><path d={path}/></svg>
        {name}
      </button>)}
    </nav>
  </div>;
}
