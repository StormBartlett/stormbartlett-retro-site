/* tslint:disable */
/* eslint-disable */

export class Renderer {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    draw(camera: Float32Array | number[], instances: Float32Array | number[]): void;
    mesh(id: number, vertices: Float32Array | number[], indices: Uint32Array | number[]): void;
    remove_mesh(id: number): void;
    remove_texture(id: number): void;
    resize(width: number, height: number): void;
    texture(id: number, width: number, height: number, pixels: Uint8Array | number[]): void;
}

export function create_renderer(canvas: HTMLCanvasElement): Promise<Renderer>;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_renderer_free: (a: number, b: number) => void;
    readonly create_renderer: (a: any) => any;
    readonly renderer_draw: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly renderer_mesh: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly renderer_remove_mesh: (a: number, b: number) => void;
    readonly renderer_remove_texture: (a: number, b: number) => void;
    readonly renderer_resize: (a: number, b: number, c: number) => void;
    readonly renderer_texture: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly __wasm_bindgen_func_elem_458: (a: number, b: number, c: number, d: any) => void;
    readonly __wasm_bindgen_func_elem_458_10: (a: number, b: number, c: number, d: any) => void;
    readonly __wasm_bindgen_func_elem_458_11: (a: number, b: number, c: number, d: any) => void;
    readonly __wasm_bindgen_func_elem_458_9: (a: number, b: number, c: number, d: any) => void;
    readonly __wasm_bindgen_func_elem_496: (a: number, b: number, c: any, d: any) => void;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export4: (a: number) => void;
    readonly __wbindgen_export5: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_export6: (a: number, b: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export7: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
