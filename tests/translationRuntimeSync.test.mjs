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

