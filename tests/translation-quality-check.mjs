import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { translateText } from "../src/translation/providers.ts";
import { DEFAULT_TRANSLATION_SETTINGS } from "../src/translation/model.ts";
import {
  translationQualitySamples,
  translationSourceSamples,
} from "./fixtures/translationQualitySamples.ts";

const output = process.env.UI_TEST_OUTPUT ?? "artifacts/translation-quality";
await mkdir(output, { recursive: true });
const browser = await chromium.connectOverCDP(
  process.env.TRANSLATION_CDP_URL ?? "http://127.0.0.1:9918",
);
const page = browser.contexts()[0].pages()[0];
const transport = (request) =>
  page.evaluate(
    (request) =>
      window.__TAURI_INTERNALS__.invoke("translation_request", { request }),
    request,
  );
const previous = JSON.parse(
  await readFile(output + "/results.json", "utf8").catch(() => "[]"),
);
const saved = (text, source, target, context) =>
  previous.find(
    (r) =>
      r.text === text &&
      r.source === source &&
      r.target === target &&
      r.context === context,
  )?.translated;
const results = [];
try {
  for (const target of ["zh-TW", "en", "ja", "ko"]) {
    for (const sample of translationQualitySamples) {
      const entry = {
        id: sample.id,
        source: "zh-CN",
        target,
        context: sample.context,
        text: sample.text,
      };
      try {
        entry.translated =
          saved(sample.text, "zh-CN", target, sample.context) ??
          (await translateText(
            sample.text,
            target,
            { ...DEFAULT_TRANSLATION_SETTINGS, source: "zh-CN", target },
            transport,
            sample.protected,
            sample.context,
          ));
        assert.ok(entry.translated.trim());
        for (const token of [...sample.protected, ...sample.numbers])
          assert.ok(entry.translated.includes(token), `${sample.id}: ${token}`);
        assert.equal(entry.translated.includes("__KEEP_"), false);
        entry.status = "ok";
      } catch (error) {
        entry.status = "failed";
        entry.error = String(error);
      }
      results.push(entry);
      console.log(JSON.stringify(entry));
    }
  }
  for (const sample of translationSourceSamples) {
    const entry = { id: "foreign-chat", ...sample, target: "zh-CN" };
    try {
      entry.translated =
        saved(sample.text, sample.source, "zh-CN", undefined) ??
        (await translateText(
          sample.text,
          "zh-CN",
          { ...DEFAULT_TRANSLATION_SETTINGS, source: sample.source },
          transport,
        ));
      assert.ok(entry.translated.trim());
      entry.status = "ok";
    } catch (error) {
      entry.status = "failed";
      entry.error = String(error);
    }
    results.push(entry);
    console.log(JSON.stringify(entry));
  }
  await writeFile(output + "/results.json", JSON.stringify(results, null, 2));
  const lines = [
    "# 五语直播语境样例",
    "",
    "使用合成文本，通过独立测试程序请求 MyMemory。用户名、表情和数字按原样保留。",
    "",
    "| 场景 | 来源 | 目标 | 原文 | 译文 | 状态 |",
    "| --- | --- | --- | --- | --- | --- |",
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.source} | ${r.target} | ${r.text.replaceAll("|", "\\|")} | ${(r.translated ?? r.error).replaceAll("|", "\\|")} | ${r.status} |`,
    ),
  ];
  await writeFile(output + "/samples.md", lines.join("\n") + "\n");
  assert.equal(
    results.filter((r) => r.status === "failed").length,
    0,
    "Some sample requests failed; see results.json",
  );
} finally {
  await browser.close();
}
