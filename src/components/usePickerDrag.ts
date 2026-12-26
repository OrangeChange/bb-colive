import { useState, type PointerEvent } from "react";

// react-colorful owns the pointer position until release. Feeding delayed
// preview values back during a drag can alternate two consecutive colors.
export function usePickerDrag<T extends object>(color: T) {
  const [start, setStart] = useState<T | null>(null);
  function begin(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return false;
    event.target.setPointerCapture(event.pointerId);
    setStart(color);
    return true;
  }
  return { color: start ?? color, begin, end: () => setStart(null) };
}
