/** What the desk's things are doing now, for anyone who wants to mention it. Written by the thing itself. */
export const deskStatus: {
  /** Null while there is no cup. `level` and `heat` run from 0 to 1. */
  cup: { level: number; heat: number; stirred: boolean } | null;
} = { cup: null };
