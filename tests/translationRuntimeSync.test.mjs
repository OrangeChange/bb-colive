import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as model from "../src/translation/model.ts";
import { MsgType } from "../src/protocol/types.ts";

test("翻译状态增量保留未变化结果，真实增删仍同步", async () => {
  const listeners = new Map();
  const settings = { target: "ja" };
  let state = { settings, results: { a: { text: "訳文" } } };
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
  assert.equal(state.settings, settings);
  assert.equal(state.pending, 1);
  receive({ results: { b: { text: "new" } }, removed: ["a"], pending: 0 });
  assert.deepEqual(Object.keys(state.results), ["b"]);
});

test("主窗口仅更新等待状态时不遍历译文缓存，新增译文只发送变动键", async () => {
  let subscriber;
  let save;
  const updates = [];
  let state = { settings: {}, results: {}, pending: 0 };
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../src/translation/runtime.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code.replaceAll("import.meta.hot", "undefined"), { exports, setTimeout: () => 0, clearTimeout() {}, require: () => ({
    ...model, createRecentConversation: () => ({}), createTranslationQueue: deps => { save = deps.save; },
    isTranslationLanguageError: () => false, isTranslationResultError: () => false,
    load: async () => ({ get: async () => undefined }), isTauri: () => true,
    listen: async () => () => {}, emit: async (name, value) => updates.push(value),
    useTranslation: { getState: () => state, setState: fn => { const prev = state; state = { ...state, ...(typeof fn === "function" ? fn(state) : fn) }; subscriber?.(state,prev); }, subscribe: fn => { subscriber = fn; return () => {}; } },
  }) });
  await exports.initializeTranslationRuntime(true);
  const results = new Proxy({ a: { text: "cached" } }, { ownKeys() { throw new Error("cache scan"); } });
  subscriber({ ...state, results, pending: 1 }, { ...state, results });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].pending, 1);
  assert.equal(Object.keys(updates[0].results).length, 0);
  save({key:"a",text:"one"});
  save({key:"b",text:"two"});
  assert.deepEqual(Object.keys(updates.at(-1).results), ["b"]);
  assert.equal(updates.at(-1).settings, undefined);
  assert.deepEqual(Object.keys(state.results), ["a","b"]);
});

test("仅显示原文时按语音播报开关预取，手动请求独立可用", async () => {
  const settings = { ...model.DEFAULT_TRANSLATION_SETTINGS, enabled: true, outputs: { main: {mode:"original"} } };
  const calls = [];
  let enabled = false;
  const exports = {};
  const code = ts.transpileModule(readFileSync(new URL("../src/translation/runtime.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  runInNewContext(code.replaceAll("import.meta.hot", "undefined"), { exports, require: () => ({
    ...model, MsgType, isTauri: () => false,
    useTranslation: {getState: () => ({settings}), setState() {}},
    useVoiceSettings: {getState: () => ({enabled})},
    createRecentConversation: () => ({record() {}}), eventTranslationFields: () => [],
    createTranslationQueue: () => ({request: (...args) => calls.push(args), clearReportedErrors() {}, isRemoved: () => false}),
  }) });
  await exports.initializeTranslationRuntime(true);
  const event = {id:"a",roomId:1,ts:1,msgType:MsgType.Danmu,text:"hello"};
  exports.acceptTranslationEvent(event);
  assert.equal(calls.length, 0);
  await exports.requestTranslation(event,"main");
  assert.equal(calls[0][2], true);
  enabled = true;
  exports.acceptTranslationEvent(event);
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1], settings.target);
});
