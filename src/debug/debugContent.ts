import type { DebugContentSet, DebugEventData, DebugContentTemplatePart } from "./debugModel.ts";

export function getDebugContentTemplate(data: DebugEventData): DebugContentTemplatePart[] {
  return data.contentTemplate ?? (data.contentSets ?? []).map((set) => ({ kind: "set", setId: set.id, name: set.name }));
}

export function debugContentSetAliases(sets: readonly DebugContentSet[]) {
  const used = new Set<string>();
  return sets.map((set) => {
    const base = set.name.replace(/[{}]/g, "").trim() || String(used.size + 1);
    let alias = base, index = 2;
    while (used.has(alias)) alias = `${base} (${index++})`;
    used.add(alias);
    return { id: set.id, alias };
  });
}

function templateReferences(data: DebugEventData) {
  const sets = data.contentSets ?? [];
  const aliases = debugContentSetAliases(sets);
  const references = aliases.map((set) => ({ alias: set.alias, part: { kind: "set" as const, setId: set.id as string | undefined, name: sets.find((item) => item.id === set.id)!.name } }));
  const used = new Set(aliases.map((set) => set.alias));
  for (const part of getDebugContentTemplate(data)) {
    if (part.kind !== "set" || references.some((entry) => entry.part.setId === part.setId && (part.setId !== undefined || entry.part.name === part.name))) continue;
    const base = part.name.replace(/[{}]/g, "").trim() || String(used.size + 1);
    let alias = base, index = 2;
    while (used.has(alias)) alias = `${base} (${index++})`;
    used.add(alias);
    references.push({ alias, part: { ...part, setId: part.setId } });
  }
  return references;
}

export function formatDebugContentTemplate(data: DebugEventData): string {
  const references = templateReferences(data);
  return getDebugContentTemplate(data).map((part) => part.kind === "text" ? part.text : `{${references.find((entry) => entry.part.setId === part.setId && (part.setId !== undefined || entry.part.name === part.name))!.alias}}`).join("");
}

export function parseDebugContentTemplate(value: string, data: DebugEventData): DebugContentTemplatePart[] {
  const references = templateReferences(data);
  const parts: DebugContentTemplatePart[] = [];
  let offset = 0;
  for (const match of value.matchAll(/\{([^{}\r\n]+)\}/g)) {
    if (match.index! > offset) parts.push({ kind: "text", text: value.slice(offset, match.index) });
    const name = match[1], reference = references.find((entry) => entry.alias === name);
    parts.push(reference ? { ...reference.part } : { kind: "set", name });
    offset = match.index! + match[0].length;
  }
  if (offset < value.length) parts.push({ kind: "text", text: value.slice(offset) });
  return parts;
}

export function debugContentTemplateProblem(data: DebugEventData): { key: string; params?: { name: string } } | undefined {
  const parts = getDebugContentTemplate(data);
  if (!parts.some((part) => part.kind === "set" || part.text.trim())) return { key: "debugPanel.issue.contentRequired" };
  for (const part of parts) {
    if (part.kind !== "set") continue;
    const set = data.contentSets?.find((set) => set.id === part.setId);
    if (!set) return { key: "debugPanel.templateMissingSet", params: { name: part.name } };
    if (!set.messages.some((text) => text.trim())) return { key: "debugPanel.templateEmptySet", params: { name: set.name } };
  }
}

export function resolveDebugContent(
  data: DebugEventData,
  identity: string,
  cursors: Map<string, number>,
  random = Math.random,
): { text: string; translation?: string } {
  if (data.contentMode === "command") return { text: data.command ?? "" };
  if (data.contentMode !== "sets" && data.contentMode !== "compose") return { text: data.text ?? "" };
  const choose = (set: DebugContentSet): { text: string; translation?: string } => {
    const entries = set.messages.flatMap((message, index) => message.split(/\r?\n/).map((text, line) => ({ text, translation: set.translations?.[index]?.split(/\r?\n/)[line] }))).filter((entry) => entry.text.trim());
    if (!entries.length) return { text: "" };
    const key = `${identity}:content:${set.id}`, cursor = cursors.get(key) ?? 0;
    cursors.set(key, cursor + 1);
    return entries[set.order === "sequential" ? cursor % entries.length : Math.min(entries.length - 1, Math.floor(random() * entries.length))];
  };
  const sets = data.contentSets ?? [];
  if (data.contentMode === "compose") {
    const chosen = new Map<string, { text: string; translation?: string }>();
    const entries = getDebugContentTemplate(data).map((part) => {
      if (part.kind === "text") return { text: part.text, translation: part.text };
      const set = sets.find((set) => set.id === part.setId);
      if (!set) return { text: "" };
      if (!chosen.has(set.id)) chosen.set(set.id, choose(set));
      return chosen.get(set.id)!;
    });
    return {
      text: entries.map((entry) => entry.text).join(""),
      ...(chosen.size > 0 && entries.length && entries.every((entry) => entry.translation !== undefined && (entry.translation.trim() || !entry.text.trim()))
        ? { translation: entries.map((entry) => entry.translation).join("") }
        : {}),
    };
  }
  let draw = random() * sets.reduce((sum, set) => sum + Math.max(0, set.weight), 0);
  const selected = sets.find((set) => set.weight > 0 && (draw -= set.weight) < 0);
  return selected ? choose(selected) : { text: "" };
}
