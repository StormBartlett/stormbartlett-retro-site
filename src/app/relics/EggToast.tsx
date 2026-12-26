import { egg, EGG_IDS, REQUIRED_EGGS, type EggId } from "../eggs";
import { useEra } from "../eras";
import { RelicArt } from "./relicArt";
import styles from "./EggToast.module.css";

/** One discovery, dressed for the current generation. The live region around it is in EasterEggs. */
export default function EggToast({ id, count, complete }: { id: EggId; count: number; complete: boolean }) {
  const era = useEra(), { name, note } = egg(id);
  return <div className={`era-root ${styles.toast}`} data-era-toast={era}>
    <span className={styles.bar} aria-hidden="true"><i/><i/><i/><b>Easter egg</b></span>
    <span className={styles.art}><RelicArt id={id} found size={44}/></span>
    <span className={styles.text}>
      <small>Easter egg found</small>
      <strong>{name}</strong>
      <span>{complete ? "You found them all. The sword is now gold." : note}</span>
    </span>
    <span className={styles.count} aria-label={`${count} of ${EGG_IDS.length} found`}>
      <b>{count}/{EGG_IDS.length}</b>
      <i style={{ width: `${Math.min(100, count / REQUIRED_EGGS.length * 100)}%` }}/>
    </span>
  </div>;
}
