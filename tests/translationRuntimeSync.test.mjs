import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

test("翻译状态增量保留未变化结果，真实增删仍同步", async () => {
  const listeners = new Map();
  let state = { results: { a: { text: "訳文" } } };
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../src/translation/runtime.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code.replaceAll("import.meta.hot", "undefined"), { exports, require: () => ({
    createRecentConversation: () => ({}), createTranslationQueue: () => ({}),
    isTauri: () => true, listen: async (name, fn) => { listeners.set(name, fn); return () => {}; },
    emitTo: async () => {}, useTranslation: { setState: fn => { state = { ...state, ...fn(state) }; } },
  }) });
  await exports.initializeTranslationRuntime(false);
  const receive = payload => listeners.get("translation:update")({ payload });
  const original = state.results;
  receive({ results: {}, removed: [], pending: 1 });
  assert.equal(state.results, original);
  assert.equal(state.pending, 1);
  receive({ results: { b: { text: "new" } }, removed: ["a"], pending: 0 });
  assert.deepEqual(Object.keys(state.results), ["b"]);
});

 test("主窗口仅更新等待状态时不遍历译文缓存", async () => {
  let subscriber;
  const updates = [];
  let state = { settings: {}, results: {}, pending: 0 };
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../src/translation/runtime.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code.replaceAll("import.meta.hot", "undefined"), { exports, setTimeout: () => 0, clearTimeout() {}, require: () => ({
    createRecentConversation: () => ({}), createTranslationQueue: () => ({}), retainTranslationResults: value => value,
    load: async () => ({ get: async () => undefined }), isTauri: () => true,
    listen: async () => () => {}, emit: async (name, value) => updates.push(value),
    useTranslation: { setState: fn => { state = { ...state, ...(typeof fn === "function" ? fn(state) : fn) }; }, subscribe: fn => { subscriber = fn; return () => {}; } },
  }) });
  await exports.initializeTranslationRuntime(true);
  const results = new Proxy({ a: { text: "cached" } }, { ownKeys() { throw new Error("cache scan"); } });
  subscriber({ ...state, results, pending: 1 }, { ...state, results });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].pending, 1);
  assert.equal(Object.keys(updates[0].results).length, 0);
});
