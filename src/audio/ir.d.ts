import type { Impulse } from "./hybrid.ts";

export function readImpulse(file: File): Promise<Impulse>;
export function loadImpulse(
    api: {
        memory: WebAssembly.Memory;
        ir_buffer(): number;
        load_ir(id: number, length: number, rate: number): number;
    },
    rack: number,
    impulse: Impulse,
): boolean;
export function packOrder(order: number[]): number;
