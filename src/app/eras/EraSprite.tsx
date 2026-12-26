/**
 * Artwork for the three generations after the one-bit Mac. It ships once in the server HTML and is
 * referenced with <use>, so it adds nothing to the JavaScript. Colours come from custom properties.
 */
const GLYPHS: Record<string, string> = {
  person: "M12 11.8a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.6-4 3.6-6 7.5-6s6.900 2 7.500 6",
  bolt: "M13.500 2.500 5 13.500h5.700L9.500 21.500 19 10.200h-6.200z",
  calculator: "M6 3h12v18H6zM9 6.500h6v3H9zM9 13h.01M12 13h.01M15 13h.01M9 17h.01M12 17h.01M15 17h.01",
  sand: "M7 3h10M7 21h10M8 3c0 5 3.500 5.500 3.500 9S8 16 8 21M16 3c0 5-3.500 5.500-3.500 9s3.500 4 3.500 9M10 19h4",
  tasks: "M5 5h14v16H5zM9 3h6v4H9zM8.500 13.500l2.300 2.300 4.700-5",
  brush: "M3.500 20.500c3.200.4 5.500-.6 5.500-3.400a2.700 2.700 0 0 0-5.400-.2c0 1.500.4 2.600-.1 3.600zM9 14.300 18.700 4.300a1.700 1.700 0 0 1 2.500 2.400L11.400 16.700",
  terminal: "M3 5h18v14H3zM7 9.500l2.700 2.500L7 14.500M12 15h4.500",
  gamepad: "M7.500 8h9a5 5 0 0 1 4.800 6.300l-.6 2.200a2 2 0 0 1-3.500.7L15.500 15h-7l-1.700 2.200a2 2 0 0 1-3.500-.7l-.6-2.200A5 5 0 0 1 7.500 8zM8 10v3M6.500 11.500h3M15.500 10.800h.01M17.500 12.500h.01",
  shapes: "M12 3.500l3.800 6.500H8.200zM4.500 14h5.500v5.500H4.500zM16.800 19.800a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  layers: "M12 4l8.500 4.300L12 12.600 3.500 8.300zM3.500 12.300l8.500 4.300 8.500-4.300M3.500 16.200l8.500 4.300 8.500-4.300",
  files: "M3 6h6.500l2 2.500H21v11H3zM3 11.500h18",
  star: "M12 3l2.600 5.700 6.200.7-4.600 4.200 1.300 6.100-5.500-3.100-5.500 3.100 1.300-6.100-4.600-4.200 6.200-.7z",
  balloon: "M12 3a6 6 0 0 1 6 6.400c0 3.600-3 6.600-6 6.600s-6-3-6-6.600A6 6 0 0 1 12 3zM10.800 16l-.8 2h4l-.8-2M12 18v3.500",
  sword: "M20.500 3.500l-1 5-8.500 8.500-4-4 8.500-8.500zM5 12.500l6.500 6.500M3.500 20.500l4-4",
  note: "M9 18V6l10-2.300V16M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z",
  leaf: "M5.500 18C4 10 9 4.500 20 4c.5 10-5 16-13.500 14M4 20.500c1.500-5 4.500-8 9-10.500",
  snake: "M4 18.500h9.500a3.300 3.300 0 0 0 0-6.500h-3a3.300 3.300 0 0 1 0-6.500H17M17 3.500v4l3.500-2z",
  mail: "M3 6h18v12.500H3zM3.500 6.500 12 13l8.500-6.500",
  sliders: "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1M15 5v4M9 10v4M17 15v4",
  trash: "M4 6.500h16M9 6.500V4h6v2.500M6 6.500l1 14h10l1-14M10 10.500v6.500M14 10.500v6.500",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15.500h6",
  chip: "M7 7h10v10H7zM10.500 10.500h3v3h-3zM9.500 3.500V7M14.500 3.500V7M9.500 17v3.500M14.500 17v3.500M3.500 9.500H7M3.500 14.500H7M17 9.500h3.500M17 14.500h3.500",
  chart: "M4 20h16M6.500 16.500v-4M11 16.500V9M15.500 16.500v-5M20 16.500V5",
  bulb: "M9 17.500h6M10 20.500h4M9 17.500c0-2-3-3.500-3-7.200a6 6 0 0 1 12 0c0 3.700-3 5.200-3 7.200",
  search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.300 15.300 20.500 20.500",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z",
  folder: "M3 6h6.500l2 2.500H21v11H3z",
  github: "M9 20c-4.500 1.400-4.500-2.300-6-3m12 5.500v-3.700c0-1 .1-1.500-.5-2.100 2.900-.3 5.500-1.400 5.500-6.200 0-1.300-.5-2.500-1.300-3.400.4-1.200.3-2.300-.1-3.400 0 0-1.100-.3-3.600 1.300a12.300 12.300 0 0 0-6.500 0C6 3.400 4.900 3.700 4.900 3.700c-.4 1.100-.5 2.200-.1 3.400A5 5 0 0 0 3.500 10.500c0 4.800 2.600 5.900 5.500 6.200-.6.6-.7 1.200-.6 2.100v3.700",
  linkedin: "M4 4h16v16H4zM8 11v5.500M8 7.700h.01M12 16.500V11M12 13.500c0-3.200 4.300-3.500 4.300 0v3",
};

/** The same drawings as masks, for the 3D screens (globals.css). */
const MASKS = Object.entries(GLYPHS).map(([id, path]) => `[data-gl=${id}]{--gl:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='${path}'/></svg>`)}")}`).join("");

export default function EraSprite() {
  return <><style dangerouslySetInnerHTML={{ __html: MASKS }} /><svg width="0" height="0" style={{ position: "absolute", left: -9999, visibility: "hidden" }} aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="aq-folder" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c6e4fc"/><stop offset=".46" stopColor="#7fbcf0"/><stop offset=".5" stopColor="#5ba5e6"/><stop offset="1" stopColor="#8fcdf8"/></linearGradient>
      <linearGradient id="aq-folder-back" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6fb1ea"/><stop offset="1" stopColor="#3a7fc4"/></linearGradient>
      <linearGradient id="aq-doc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff"/><stop offset="1" stopColor="#dfe5ec"/></linearGradient>
      <linearGradient id="aq-bin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f4f7fa"/><stop offset=".3" stopColor="#b9c3cd"/><stop offset=".55" stopColor="#eef2f6"/><stop offset="1" stopColor="#8e99a5"/></linearGradient>
      <symbol id="pl-folder" viewBox="0 0 48 48">
        <path d="M5 11.500a2.500 2.500 0 0 1 2.500-2.500h10.300a2.500 2.500 0 0 1 2 1l2.200 3h18.500a2.500 2.500 0 0 1 2.500 2.500V20H5z" fill="url(#aq-folder-back)" stroke="#2b659f" strokeWidth=".7"/>
        <path d="M3.200 19.500a2 2 0 0 1 2-2.200h37.600a2 2 0 0 1 2 2.200l-1.700 18.300a2.500 2.500 0 0 1-2.500 2.200H7.400a2.500 2.500 0 0 1-2.500-2.200z" fill="url(#aq-folder)" stroke="#2f6da9" strokeWidth=".7"/>
        <path d="M4.600 18.700h38.800" stroke="#fff" strokeOpacity=".85"/>
      </symbol>
      <symbol id="pl-doc" viewBox="0 0 48 48">
        <path d="M10 3.500h20L39 12.500v32H10z" fill="url(#aq-doc)" stroke="#8b96a3" strokeWidth=".8"/>
        <path d="M30 3.500V12.500h9z" fill="#c9d2dc" stroke="#8b96a3" strokeWidth=".8"/>
      </symbol>
      <symbol id="pl-bin" viewBox="0 0 48 48">
        <path d="M9 10h30l-3.200 33a2.500 2.500 0 0 1-2.500 2H14.700a2.500 2.500 0 0 1-2.500-2z" fill="url(#aq-bin)" stroke="#77828e" strokeWidth=".8"/>
        <g stroke="#6d7884" strokeOpacity=".55" strokeWidth=".9" fill="none"><path d="M14 12l2.500 31M19 12l1.300 31M24 12v31M29 12l-1.300 31M34 12l-2.500 31M10 18h28M10.500 25h27M11.300 32h25.400M12 39h24"/></g>
        <ellipse cx="24" cy="10" rx="15.500" ry="3.600" fill="#5b6570" stroke="#e6ecf2" strokeWidth="1.600"/>
      </symbol>
      {Object.entries(GLYPHS).map(([id, path]) => <symbol key={id} id={`gl-${id}`} viewBox="0 0 24 24"><path d={path} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" style={{ strokeWidth: "var(--gl-line,1.6)", fill: "var(--gl-fill,none)" }}/></symbol>)}
    </defs>
  </svg></>;
}
