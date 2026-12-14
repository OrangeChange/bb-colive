import assert from "node:assert/strict";
import test from "node:test";
import pkg from "../package.json" with { type: "json" };
import {buildDiagnosticExportFileName} from "../src/diagnostics/diagnosticBridge.ts";

test("导出名只含版本和分享类型", () => {
  assert.equal(buildDiagnosticExportFileName(false), "BB-CoLive-" + pkg.version + "-diagnostic.zip");
  assert.equal(buildDiagnosticExportFileName(true), "BB-CoLive-" + pkg.version + "-detailed.zip");
});
