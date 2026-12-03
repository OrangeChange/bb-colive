declare module "*eventTransitions.mjs" {
  export const EVENT_TRANSITION_CSS: string;
  export function hasThemeEntryMotion(node: HTMLElement): boolean;
  export function prioritizeNativeThemeEntry(node: HTMLElement): void;
  export function applyEventTransition(node: HTMLElement, animation?: { preset: string; durationMs: number; preferThemeAnimation?: boolean }, removing?: boolean): void;
}
