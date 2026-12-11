import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");

test("登录恢复和扫码流程写入功能诊断，但不写入 cookie 或令牌", () => {
  const login = read("../src/protocol/login.ts");
  const session = read("../src/stores/session.ts");
  assert.match(login, /recordFeatureDiagnostic/);
  assert.match(login, /featureId:\s*["']session["']/);
  assert.match(session, /recordFeatureDiagnostic/);
  assert.match(session, /featureId:\s*["']session["']/);
  assert.doesNotMatch(login, /data:\s*\{[^}]*cookie/si);
  assert.doesNotMatch(login, /data:\s*\{[^}]*token/si);
});


test("退出登录向调用方报告删除和保存失败", async () => {
  const ts = await import("typescript");
  const { runInNewContext } = await import("node:vm");
  for (const failure of ["load", "delete", "save", null]) {
    const calls = [];
    const store = Object.fromEntries(["delete", "save"].map(name => [name, async () => {
      calls.push(name);
      if (failure === name) throw new Error(name);
    }]));
    const exports = {};
    const code = ts.transpileModule(read("../src/protocol/login.ts"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    runInNewContext(code, { exports, require: id => id.includes("appData") ? {
      load: async () => { if (failure === "load") throw new Error("load"); return store; },
    } : {}, });
    if (failure) await assert.rejects(exports.clearSession(), new RegExp(failure));
    else { await exports.clearSession(); assert.deepEqual(calls, ["delete", "save"]); }
  }
});
