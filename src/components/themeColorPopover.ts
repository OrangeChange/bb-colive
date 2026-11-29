export type ThemeColorPopoverPosition = { left: number; top: number; maxHeight?: number };

export function placeThemeColorPopover(
  anchor: { left: number; top: number; bottom: number },
  viewport: { width: number; height: number },
  panel: { width: number; height: number } = { width: 270, height: 430 },
): ThemeColorPopoverPosition {
  const availableHeight = Math.max(0, viewport.height - 12);
  const below = Math.max(0, Math.min(availableHeight, viewport.height - anchor.bottom - 12));
  const above = Math.max(0, Math.min(availableHeight, anchor.top - 12));
  const useBelow = panel.height <= below || (panel.height > above && below >= above);
  const space = useBelow ? below : above;
  const height = Math.min(panel.height, space);
  const top = useBelow ? anchor.bottom + 6 : anchor.top - height - 6;
  return {
    left: Math.max(6, Math.min(anchor.left, viewport.width - panel.width - 6)),
    top: Math.max(6, Math.min(top, viewport.height - height - 6)),
    ...(panel.height > space ? { maxHeight: space } : {}),
  };
}
