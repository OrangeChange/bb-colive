import { useEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import { Button } from "../../components/shadcn/button";
import { Checkbox } from "../../components/shadcn/checkbox";
import { t } from "./controls";
import { selectVisible } from "./interactionModel";

export function SelectionTools({
  selected,
  visible,
  onChange,
}: {
  selected: string[];
  visible: string[];
  onChange: (ids: string[]) => void;
}) {
  const hidden = selected.filter((id) => !visible.includes(id)).length;
  return (
    <div className="debug-selection-tools">
      <Button
        variant="ghost"
        size="sm"
        disabled={!visible.length}
        onClick={() => onChange(selectVisible(selected, visible, "all"))}
      >
        {t("selectAll")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={!visible.length}
        onClick={() => onChange(selectVisible(selected, visible, "invert"))}
      >
        {t("invertSelection")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={!selected.length}
        onClick={() => onChange([])}
      >
        {t("clearSelection")}
      </Button>
      {hidden > 0 && (
        <span className="debug-hint">
          {t("selectionScope", { count: selected.length, hidden })}
        </span>
      )}
    </div>
  );
}
export function SelectAll({
  selected,
  visible,
  onChange,
  label,
}: {
  label?: string;
  selected: string[];
  visible: string[];
  onChange: (ids: string[]) => void;
}) {
  const count = visible.filter((id) => selected.includes(id)).length;
  return (
    <Checkbox
      aria-label={label ?? t("selectAll")}
      disabled={!visible.length}
      checked={
        count === 0 ? false : count === visible.length ? true : "indeterminate"
      }
      onCheckedChange={(value) =>
        onChange(
          selectVisible(selected, visible, value === true ? "all" : "none"),
        )
      }
    />
  );
}
export function SortHandle({
  id,
  name,
  onMove,
}: {
  id: string;
  name: string;
  onMove: (source: string, target: string) => void;
}) {
  const [announcement, setAnnouncement] = useState("");
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => () => cleanup.current(), []);
  const moved = (handle: HTMLButtonElement, target: string) => {
    const list = handle.closest("[data-sort-list]")!;
    const previous = handle.getBoundingClientRect().top;
    const position =
      [...list.querySelectorAll(":scope > [data-sort-id]")].findIndex(
        (el) => el.getAttribute("data-sort-id") === target,
      ) + 1;
    onMove(id, target);
    requestAnimationFrame(() => {
      const next = list.querySelector<HTMLElement>(
        `[data-sort-id="${CSS.escape(id)}"]`,
      );
      const button =
        next?.querySelector<HTMLButtonElement>(".debug-sort-handle");
      next?.scrollIntoView({ block: "nearest", inline: "nearest" });
      button?.focus({ preventScroll: true });
      if (next && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        next.animate(
          [
            {
              transform: `translateY(${previous - (button?.getBoundingClientRect().top ?? previous)}px)`,
            },
            { transform: "translateY(0)" },
          ],
          { duration: 140, easing: "ease-out" },
        );
      setAnnouncement(t("orderChanged", { name, position }));
    });
  };
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="debug-sort-handle"
        aria-label={t("dragNamed", { name })}
        title={t("dragNamed", { name })}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={(e) => {
          if (!e.altKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          const list = e.currentTarget.closest("[data-sort-list]")!;
          const ids = [...list.querySelectorAll(":scope > [data-sort-id]")].map(
            (el) => el.getAttribute("data-sort-id")!,
          );
          const target = ids[ids.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1)];
          if (target) moved(e.currentTarget, target);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          const handle = e.currentTarget,
            row = handle.closest<HTMLElement>("[data-sort-id]")!,
            list = handle.closest<HTMLElement>("[data-sort-list]")!;
          const pointer = e.pointerId;
          let y = e.clientY,
            target = id,
            frame = 0,
            lastTime = 0;
          const rows = () => [
            ...list.querySelectorAll<HTMLElement>(":scope > [data-sort-id]"),
          ];
          const update = () => {
            const all = rows();
            const dest =
              all.find((el) => y < el.getBoundingClientRect().bottom) ??
              all[all.length - 1];
            target = dest?.dataset.sortId ?? id;
            for (const el of all) delete el.dataset.drop;
            if (target !== id && dest)
              dest.dataset.drop =
                all.indexOf(row) < all.indexOf(dest) ? "after" : "before";
          };
          let viewport: HTMLElement | null = list.parentElement;
          while (
            viewport &&
            !(
              viewport.scrollHeight > viewport.clientHeight &&
              /auto|scroll/.test(getComputedStyle(viewport).overflowY)
            )
          )
            viewport = viewport.parentElement;
          const scroll = (time: number) => {
            if (viewport) {
              const rect = viewport.getBoundingClientRect(),
                zone = Math.min(48, rect.height / 3);
              const speed =
                y < rect.top + zone
                  ? -Math.min(1, (rect.top + zone - y) / zone)
                  : y > rect.bottom - zone
                    ? Math.min(1, (y - rect.bottom + zone) / zone)
                    : 0;
              viewport.scrollTop +=
                speed * Math.min(32, time - (lastTime || time)) * 0.7;
              update();
            }
            lastTime = time;
            frame = requestAnimationFrame(scroll);
          };
          const clear = () => {
            cancelAnimationFrame(frame);
            for (const el of rows()) delete el.dataset.drop;
            delete row.dataset.sorting;
            document.documentElement.classList.remove("debug-sorting");
            document.removeEventListener("pointermove", move);
            document.removeEventListener("pointerup", end);
            document.removeEventListener("pointercancel", cancel);
            document.removeEventListener("keydown", escape);
            handle.removeEventListener("lostpointercapture", cancel);
            if (handle.hasPointerCapture(pointer))
              handle.releasePointerCapture(pointer);
            cleanup.current = () => {};
          };
          const move = (event: PointerEvent) => {
            if (event.pointerId !== pointer) return;
            y = event.clientY;
            update();
          };
          const end = (event: PointerEvent) => {
            if (event.pointerId !== pointer) return;
            clear();
            if (target !== id) moved(handle, target);
          };
          const cancel = () => {
            clear();
            handle.focus({ preventScroll: true });
          };
          const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              cancel();
            }
          };
          cleanup.current = clear;
          row.dataset.sorting = "true";
          document.documentElement.classList.add("debug-sorting");
          handle.setPointerCapture(pointer);
          document.addEventListener("pointermove", move);
          document.addEventListener("pointerup", end);
          document.addEventListener("pointercancel", cancel);
          document.addEventListener("keydown", escape);
          handle.addEventListener("lostpointercapture", cancel);
          frame = requestAnimationFrame(scroll);
        }}
      >
        <GripVertical />
      </Button>
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </>
  );
}
