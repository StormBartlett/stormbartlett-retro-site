"use client";

import { useState } from "react";
import { allEggsFound, egg, EGG_IDS, REQUIRED_EGGS, resetEggs, useFoundEggs } from "../eggs";
import { RelicArt } from "../relics/relicArt";
import styles from "./Relics.module.css";

/** The collection: found relics in colour, the rest as a silhouette with a hint. Built from eggs.ts. */
export default function Relics() {
  const found = useFoundEggs(), [asking, setAsking] = useState(false);
  const required = REQUIRED_EGGS.filter(id => found.includes(id)).length, complete = allEggsFound(found);
  return <section className={styles.relics} aria-label="Easter eggs">
    <header className={styles.head}>
      <strong>{found.length} of {EGG_IDS.length} found</strong>
      <div className={styles.track} role="progressbar" aria-label="Found so far" aria-valuemin={0} aria-valuemax={REQUIRED_EGGS.length} aria-valuenow={required}><i style={{ width: `${required / REQUIRED_EGGS.length * 100}%` }}/></div>
      <p>{complete ? "You found them all. The sword is now gold." : "Find them all to turn the sword gold."}</p>
    </header>
    <ul className={styles.grid}>
      {EGG_IDS.map(id => {
        const has = found.includes(id), { name, hint, note, bonus } = egg(id);
        return <li key={id} data-found={has ? "" : undefined}>
          <span className={styles.art}><RelicArt id={id} found={has} size={46}/></span>
          <span className={styles.words}><strong>{has ? name : "Not found yet"}</strong><span>{has ? note ?? hint : hint}</span>{bonus && <small>Bonus</small>}</span>
        </li>;
      })}
    </ul>
    {found.length > 0 && <footer className={styles.foot}>
      {asking
        ? <><span>Reset all?</span><button type="button" onClick={() => { resetEggs(); setAsking(false); }}>Reset</button><button type="button" onClick={() => setAsking(false)}>Cancel</button></>
        : <button type="button" onClick={() => setAsking(true)}>Reset</button>}
    </footer>}
  </section>;
}
