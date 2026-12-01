export interface Rig { setLook(look: unknown): unknown; lookAt(x: number, y: number): void; act(name: string): void; play(m: unknown): void; readonly mode: string }
export const Chibi: { mount(el: HTMLElement, opts?: { mode?: string; cls?: DOMTokenList; still?: boolean; noPointer?: boolean; sleepMs?: number; face?: string }): Rig; PRESETS: Record<string, unknown> };
