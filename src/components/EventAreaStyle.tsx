import {useNativeWidths} from "./useNativeWidths";
import { useId, useMemo } from "react";
import { createEventAreaConfigCss, type EventAreaStyleInput } from "../eventAreaStyleConfig";

/** 每个区域实例生成一份有限配置，与事件数量无关。 */
export function useEventAreaStyle(input: EventAreaStyleInput) {
  const scope = useId();
  const { settings, layout, fontSize, padding, spacing } = input;
  const css = useMemo(() => createEventAreaConfigCss(scope, { settings, layout, fontSize, padding, spacing }),
    [scope, settings, layout, fontSize, padding, spacing]);
  useNativeWidths(scope, css);
  return {
    scope,
    css,
    style: <style data-event-style-config={scope}>{css}</style>,
  };
}
