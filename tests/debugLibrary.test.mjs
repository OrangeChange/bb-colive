import test from "node:test";
import assert from "node:assert/strict";
import {
  createDefaultDebugLibrary,
  loadDebugLibrary,
  saveDebugConfig,
  saveDebugPreset,
  selectDebugLibrary,
  collectDebugRequirements,
  debugMissingRequirements,
  rebindDebugPreset,
} from "../src/debug/debugLibrary.ts";
const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
};

test("已有礼物性质归入对应分类并保留内容与发送安排", () => {
  const s = storage(),
    l = createDefaultDebugLibrary(),
    c = l.configs[0],
    p = l.presets[0];
  const event = c.events.find((e) => e.type === "gift");
  p.steps[0].events.push({ id: "old-gift-row", eventId: event.id, count: 2, weight: 20 });
  event.data = {
    ...event.data,
    giftNature: "blind",
    blindId: 123,
    blindName: "保存的盲盒",
    blindPrice: 25,
    boxes: 2,
  };
  p.requirements = collectDebugRequirements(c, p);
  s.setItem(
    "bb-colive-debug-configs",
    JSON.stringify({ items: [c], selectedId: c.id }),
  );
  s.setItem(
    "bb-colive-debug-presets",
    JSON.stringify({ items: [p], selectedId: p.id }),
  );
  const loaded = loadDebugLibrary(s),
    next = loaded.configs[0].events.find((e) => e.id === event.id);
  assert.equal(next.type, "blindGift");
  assert.deepEqual(next.data, event.data);
  assert.equal(
    loaded.presets[0].requirements.find((r) => r.eventId === event.id).type,
    "blindGift",
  );
  assert.deepEqual(loaded.presets[0].steps, p.steps);
});
test("test configurations and sending presets save independently and restore selection", () => {
  const s = storage(),
    initial = loadDebugLibrary(s),
    config = structuredClone(initial.configs[0]),
    preset = structuredClone(initial.presets[0]);
  config.groups[0].count = 77;
  preset.steps[0].events[0].count = 7;
  saveDebugConfig(config, s);
  let loaded = loadDebugLibrary(s);
  assert.equal(
    loaded.configs.find((c) => c.id === config.id).groups[0].count,
    77,
  );
  assert.equal(loaded.presets[0].steps[0].events[0].count, 10);
  saveDebugPreset(preset, s);
  loaded = loadDebugLibrary(s);
  assert.equal(
    loaded.presets.find((p) => p.id === preset.id).steps[0].events[0].count,
    7,
  );
  assert.equal(
    loaded.configs.find((c) => c.id === config.id).groups[0].count,
    77,
  );
  selectDebugLibrary(config.id, preset.id, s);
  assert.equal(loadDebugLibrary(s).selectedPresetId, preset.id);
  assert(![...s.values.keys()].some((k) => k === "bb-colive-debug-rules"));
});
test("default references stay stable across reloads and contain only ordinary text in chat", () => {
  const a = createDefaultDebugLibrary(),
    b = createDefaultDebugLibrary();
  assert.deepEqual(
    a.configs[0].events.map((e) => e.id),
    b.configs[0].events.map((e) => e.id),
  );
  assert.equal(debugMissingRequirements(a.configs[0], a.presets[0]).length, 0);
  const chat = a.configs[0].events.find((e) => e.type === "chat");
  assert(!JSON.stringify(chat.data).includes("涓婅溅"));
  assert(!JSON.stringify(chat.data).includes("鐐规瓕"));
});
test("missing requirements retain names and rebind every step without changing event contents", () => {
  const l = createDefaultDebugLibrary(),
    config = structuredClone(l.configs[0]),
    preset = structuredClone(l.presets[1]),
    old = config.events.find((e) => e.type === "gift"),
    replacement = { ...old, id: "replacement", name: "鍙︿竴绀肩墿" };
  preset.steps[0].events.push({ id: "old-gift-row", eventId: old.id, count: 2, weight: 20 });
  config.events = config.events.filter((e) => e.id !== old.id);
  config.events.push(replacement);
  preset.requirements = collectDebugRequirements(l.configs[0], preset);
  assert(
    debugMissingRequirements(config, preset).some((r) => r.name === old.name),
  );
  const before = JSON.stringify(config),
    next = rebindDebugPreset(preset, old.id, replacement.id);
  assert.equal(JSON.stringify(config), before);
  assert(!next.steps.some((s) => s.events.some((e) => e.eventId === old.id)));
  assert(
    next.steps.some((s) => s.events.some((e) => e.eventId === replacement.id)),
  );
  assert(
    !debugMissingRequirements(config, next).some((r) => r.eventId === old.id),
  );
});
test("reading or saving a broken settings file does not overwrite it silently", () => {
  const s = storage();
  s.setItem("bb-colive-debug-configs", "{");
  assert.throws(() => loadDebugLibrary(s));
  assert.equal(s.getItem("bb-colive-debug-configs"), "{");
});

import * as library from "../src/debug/debugLibrary.ts";
test("来源引用、独立重命名和删除保留安排", () => {
  const s = storage(),
    l = loadDebugLibrary(s),
    c = l.configs[0],
    p = l.presets[0];
  assert.equal(p.configId, c.id);
  library.renameDebugPreset(p.id, "改名", s);
  assert.equal(loadDebugLibrary(s).presets[0].name, "改名");
  assert.throws(() => library.removeDebugConfig(c.id, undefined, s));
  library.removeDebugPreset(l.presets[0].id, s);
  library.removeDebugPreset(l.presets[1].id, s);
  library.removeDebugConfig(c.id, undefined, s);
  assert.deepEqual(loadDebugLibrary(s).configs, []);
  assert.deepEqual(loadDebugLibrary(s).presets, []);
});
test("旧覆盖转为独立事件，缺失来源保留内容", () => {
  const l = createDefaultDebugLibrary(),
    c = l.configs[0],
    p = l.presets[0];
  p.steps[0].events[0].overrides = { text: "独立正文", contentMode: "fixed" };
  const n = library.materializeDebugPresetOverrides(c, p);
  assert.equal(n.changed, true);
  assert.equal(n.preset.steps[0].events[0].overrides, undefined);
  assert.equal(n.config.events.at(-1).data.text, "独立正文");
  assert.equal(c.events.length + 1, n.config.events.length);
  p.steps[0].events[0].eventId = "missing";
  assert.deepEqual(
    library.materializeDebugPresetOverrides(c, p).preset.steps[0].events[0]
      .overrides,
    { text: "独立正文", contentMode: "fixed" },
  );
});

test("legacy source resolution and override conversion persist both scopes", () => {
  const s = storage(),
    l = createDefaultDebugLibrary(),
    c = l.configs[0],
    p = l.presets[0];
  delete p.configId;
  p.steps[0].events[0].overrides = { text: "saved override" };
  const other = { ...structuredClone(c), id: "other", events: [] };
  s.setItem(
    "bb-colive-debug-configs",
    JSON.stringify({ items: [other, c], selectedId: other.id }),
  );
  s.setItem(
    "bb-colive-debug-presets",
    JSON.stringify({ items: [p], selectedId: p.id }),
  );
  const loaded = loadDebugLibrary(s);
  assert.equal(loaded.presets[0].configId, c.id);
  assert.equal(loaded.configs[1].events.at(-1).data.text, "saved override");
  assert.deepEqual(loadDebugLibrary(s), loaded);
  const replacement = { ...structuredClone(c), id: "replacement", events: [] };
  saveDebugConfig(replacement, s);
  library.removeDebugConfig(c.id, replacement.id, s);
  const final = loadDebugLibrary(s);
  assert.equal(final.presets[0].configId, replacement.id);
  assert.deepEqual(final.presets[0].steps, loaded.presets[0].steps);
  assert.deepEqual(
    final.presets[0].requirements,
    loaded.presets[0].requirements,
  );
  assert.equal(
    library.resolveDebugPresetConfigId(
      { ...p, configId: "missing" },
      [c],
      c.id,
    ),
    "missing",
  );
});

test("同一步保留多份旧覆盖时，名称可区分且各自内容不丢失", () => {
  const l = createDefaultDebugLibrary(),
    c = l.configs[0],
    p = l.presets[0],
    row = p.steps[0].events[0];
  p.steps[0].events = [
    { ...row, id: "a", overrides: { text: "内容甲", contentMode: "fixed" } },
    { ...row, id: "b", overrides: { text: "内容乙", contentMode: "fixed" } },
  ];
  const next = library.materializeDebugPresetOverrides(c, p),
    a = next.config.events.find(
      (e) => e.id === next.preset.steps[0].events[0].eventId,
    ),
    b = next.config.events.find(
      (e) => e.id === next.preset.steps[0].events[1].eventId,
    );
  assert.notEqual(a.name, b.name);
  assert.equal(a.data.text, "内容甲");
  assert.equal(b.data.text, "内容乙");
});
