import { createContext, useContext } from "react";
export const EventCopyContext = createContext<(text: string) => string>(
  (text) => text,
);
export function Copy({ value }: { value: string | undefined }) {
  const copy = useContext(EventCopyContext);
  return value ? copy(value) : null;
}
export function useEventCopy() {
  return useContext(EventCopyContext);
}
