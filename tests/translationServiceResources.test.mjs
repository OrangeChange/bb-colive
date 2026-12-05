import test from "node:test";
import assert from "node:assert/strict";

test("API 入口随服务和接入方式提供，不给自建及兼容协议预设收费入口", async () => {
  const { translationServiceResources } = await import("../src/translation/serviceResources.ts");
  assert.ok(translationServiceResources({ provider: "openai" }).console);
  for (const provider of ["openai", "claude", "gemini"]) assert.equal(translationServiceResources({ provider, endpoint: "https://example.com/v1" }), undefined);
  assert.equal(translationServiceResources({ provider: "http" }), undefined);
  assert.equal(translationServiceResources({ provider: "mymemory" }).console, undefined);
  assert.equal(translationServiceResources({ provider: "libretranslate", endpoint: "http://localhost:5000" }).console, undefined);
  assert.ok(translationServiceResources({ provider: "libretranslate", endpoint: "https://libretranslate.com" }).console);
  assert.match(translationServiceResources({ provider: "google", options: { edition: "advanced" } }).console, /serviceaccounts/);
});
