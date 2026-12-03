import type { DebugViewerGroup } from "../debugModel.ts";
export function audienceIssue(
  group: DebugViewerGroup,
  groups: DebugViewerGroup[],
) {
  if (!group.name.trim())
    return { field: "name", tab: "identity", key: "nameRequired" };
  if (
    groups.some((g) => g.id !== group.id && g.name.trim() === group.name.trim())
  )
    return { field: "name", tab: "identity", key: "nameDuplicate" };
  for (const field of [
    "glory",
    "medalLevel",
    "userLevel",
    "currentRank",
  ] as const) {
    const value = group[field];
    if (!value) continue;
    if (value.mode === "range" && value.min > value.max)
      return { field, tab: "levels", key: "rangeInvalid" };
    if (
      value.mode === "weighted" &&
      (!value.weights.length ||
        value.weights.some((w) => w.weight < 0) ||
        !value.weights.some((w) => w.weight > 0))
    )
      return { field, tab: "levels", key: "weightsInvalid" };
  }
  for (const field of [
    "adminPercent",
    "medalPercent",
    "lightPercent",
    "currentMedalPercent",
  ] as const)
    if (group[field] < 0 || group[field] > 100)
      return {
        field,
        tab: field === "adminPercent" ? "identity" : "levels",
        key: "percentInvalid",
      };
  if (
    group.guardMode === "weighted" &&
    (group.guardWeights.some((w) => w < 0) ||
      !group.guardWeights.some((w) => w > 0))
  )
    return { field: "guardWeights", tab: "identity", key: "weightsInvalid" };
}
export function reorderVisible<T extends { id: string }>(
  items: T[],
  visibleIds: string[],
  source: string,
  target: string,
): T[] {
  const visible = items.filter((x) => visibleIds.includes(x.id)),
    from = visible.findIndex((x) => x.id === source),
    to = visible.findIndex((x) => x.id === target);
  if (from < 0 || to < 0 || from === to) return items;
  const next = [...visible];
  next.splice(to, 0, next.splice(from, 1)[0]);
  let index = 0;
  return items.map((x) => (visibleIds.includes(x.id) ? next[index++] : x));
}
export function selectVisible(
  selected: string[],
  visible: string[],
  action: "all" | "invert" | "none",
): string[] {
  const outside = selected.filter((id) => !visible.includes(id));
  return [
    ...outside,
    ...(action === "all"
      ? visible
      : action === "invert"
        ? visible.filter((id) => !selected.includes(id))
        : []),
  ];
}
export function validateEventNames(events: { id: string; name: string }[]) {
  const names = new Set<string>();
  for (const event of events) {
    const name = event.name.trim();
    if (!name) return { id: event.id, key: "nameRequired" };
    if (names.has(name)) return { id: event.id, key: "nameDuplicate" };
    names.add(name);
  }
}
