import type { DebugSendingPreset, DebugTestConfig } from "../debugModel.ts";

export function debugPresetHasSavedReferences(
  savedConfig: DebugTestConfig | undefined,
  preset: DebugSendingPreset,
): boolean {
  if (!savedConfig) return false;
  const groupExists = (id: string) =>
    id === "all" ||
    id === "guards" ||
    savedConfig.groups.some((g) => g.id === id);
  return preset.steps.every(
    (step) =>
      (!step.overrideViewers || groupExists(step.viewerGroupId)) &&
      step.events.every((row) =>
        savedConfig.events.some((event) => event.id === row.eventId),
      ),
  );
}
