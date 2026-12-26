import styles from "./ProjectTasks.module.css";

const CURRENT_WORK = [
  { name: "Noteception", role: "Current project", text: "React/Next.js product architecture, transcript and note workflows with AI, and search-backed interfaces.", href: "https://noteception.com", link: "noteception.com" },
  { name: "UNSW", role: "Software developer", text: "Software development at the University of New South Wales." },
];

export default function ProjectTasks() {
  return <section className={styles.root} aria-label="Project Manager">
    <h2 className={styles.heading}>Current work</h2>
    <ul className={styles.list}>{CURRENT_WORK.map(work => <li key={work.name}>
      <h3>{work.name}</h3><span className={styles.role}>{work.role}</span>
      <p>{work.text}</p>
      {work.href && <a href={work.href} target="_blank" rel="noopener noreferrer">{work.link}</a>}
    </li>)}</ul>
  </section>;
}
