/** A card in an app that lives in its own frame, in that frame's pixels. The 2029 desktop draws it as glass. */
export type Guest = { id: string; x: number; y: number; w: number; h: number; r: number; opacity: number; /** Flows together with the other linked cards. */ linked?: boolean };

/** `draw` is there only while the desktop has real glass. Lower cards come first. */
export const glassGuests = { list: new Map<HTMLElement, Guest[]>(), draw: null as (() => void) | null };
