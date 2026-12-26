export function readGlb(bytes: Buffer): { json: any; bin: Buffer }; // eslint-disable-line @typescript-eslint/no-explicit-any
/** The compressed file, or null when it already is one. */
export function optimize(bytes: Buffer): Promise<Buffer | null>;
/** The file with its pictures as WebP, or null when they already are. */
export function shrinkPictures(bytes: Buffer): Promise<Buffer | null>;
