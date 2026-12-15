import type { StylePreviewSnapshot } from "../preview/stylePreviewState.ts";

export type CanvasSize = { width: number; height: number };

export function previewArrangement(state: StylePreviewSnapshot | null) {
  return state?.kind === "compatible" ? state.content.previewPolicy?.arrangement : state?.content.arrangement;
}

export function randomCanvas(state: StylePreviewSnapshot | null): CanvasSize | undefined {
  if (!state || previewArrangement(state)?.mode !== "random") return;
  return { width: state.width, height: state.height };
}

export function initialPreviewSize(size: CanvasSize, available: CanvasSize) {
  const maxWidth = Math.min(960, available.width - 40);
  const maxHeight = Math.min(720, available.height - 80);
  const fit = Math.min(maxWidth / size.width, maxHeight / size.height);
  return {
    width: Math.round(size.width * fit),
    height: Math.round(size.height * fit),
  };
}
