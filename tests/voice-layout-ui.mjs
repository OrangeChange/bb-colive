import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
const out = process.env.UI_TEST_OUTPUT ?? "artifacts/voice-layout";
await mkdir(out, { recursive: true });
const b = await chromium.launch({ headless: true }),
  p = await b.newPage({ viewport: { width: 1200, height: 1000 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
if (!process.env.VOICE_LAYOUT_REAL_EDGE) await p.route("**/voices/list?**", (r) =>
  r.fulfill({
    json: [
      {
        ShortName: "zh-CN-XiaoxiaoNeural",
        FriendlyName:
          "Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)",
        Locale: "zh-CN",
      },
    ],
  }),
);
await p.addInitScript(() => {
  performance.setResourceTimingBufferSize(20000);
  window.testModule = (name) =>
    import(
      performance
        .getEntriesByType("resource")
        .map((r) => r.name)
        .filter((n) => n.includes(name))
        .at(-1) || name
    );
});
await p.goto("http://127.0.0.1:1438/tests/fixtures/voiceTranslation.html");
await p.locator("#voice-template-language").waitFor();
const problems = [];
for (const lang of ["zh-CN", "zh-Hant", "en", "ja"])
  for (const engine of ["edge-online", "fish-audio", "custom-http"])
    for (const width of [2048, 1200, 960, 760, 360]) {
      if (process.env.VOICE_LAYOUT_DARK_ONLY && lang !== "ja") continue;
      await p.setViewportSize({ width, height: width === 960 ? 720 : 1000 });
      await p.evaluate(
        async ({ lang, engine, width }) => {
          (await window.testModule("/src/i18n/index.ts")).setUiLanguage(lang);
          document.documentElement.lang = lang;
          (
            await window.testModule("/src/voice/voiceSettings.ts")
          ).useVoiceSettings
            .getState()
            .setVoiceSettings({ engine });
          document.body.style.zoom = width === 360 ? "1.25" : "1";
          (await window.testModule("/src/theme.ts")).applyThemeToDocument(
            "sakura",
            lang === "ja" ? "dark" : "light",
          );
          document.querySelectorAll("details").forEach((e) => (e.open = true));
        },
        { lang, engine, width },
      );
      const issue = await p.locator(".voice-tts-panel").evaluate((root) => {
        const issues = [];
        if (root.getBoundingClientRect().right > innerWidth + 2)
          issues.push({ type: "panel exceeds viewport" });
        for (const control of root.querySelectorAll(".voice-setting-control")) {
          const parent = control
            .closest(".voice-setting-row")
            .getBoundingClientRect();
          for (const child of control.children) {
            const r = child.getBoundingClientRect();
            if (r.width && r.right > parent.right + 2)
              issues.push({
                type: "control overflow",
                text: control
                  .closest(".voice-setting-row")
                  .textContent.slice(0, 90),
                width: r.width,
                available: parent.width,
              });
          }
        }
        for (const row of root.querySelectorAll(
          ".voice-event-types .voice-setting-row",
        )) {
          const label = row.querySelector(".voice-setting-label-text");
          const button = row.querySelector('[role="switch"]');
          const range = document.createRange();
          range.selectNodeContents(label);
          if (
            button.getBoundingClientRect().left -
              range.getBoundingClientRect().right >
            row.getBoundingClientRect().width / 2
          )
            issues.push({
              type: "switch detached from label",
              text: label.textContent,
            });
        }
        const rows = [...root.querySelectorAll(".voice-setting-row")].filter(
          (e) =>
            !e.querySelector("[role=switch]") &&
            !e.classList.contains("voice-setting-stacked"),
        );
        const frame = root
          .querySelector(".voice-panel-frame")
          .getBoundingClientRect();
        if (frame.width >= 600) {
          for (const label of root.querySelectorAll(
            ".voice-event-types .voice-setting-label-text, .voice-priority-grid .voice-setting-label-text, .voice-queue-settings .voice-setting-label-text",
          )) {
            if (label.offsetHeight > parseFloat(getComputedStyle(label).lineHeight) + 1)
              issues.push({ type: "setting label wraps unnecessarily", text: label.textContent });
          }
        }
        if (frame.width < 360) {
          for (const row of rows) {
            const label = row
                .querySelector(".voice-setting-label")
                .getBoundingClientRect(),
              control = row
                .querySelector(".voice-setting-control")
                .getBoundingClientRect();
            if (control.top < label.bottom - 1)
              issues.push({
                type: "narrow row did not stack",
                text: row.textContent.slice(0, 60),
              });
          }
        }
        return issues;
      });
      if (width === 960) {
        const columns = await p
          .locator(".voice-tts-panel .voice-setting-grid")
          .evaluateAll((grids) =>
            grids.map((e) => ({
              engine: e.classList.contains("voice-engine-fields"),
              count:
                getComputedStyle(e).gridTemplateColumns.split(/\s+/).length,
            })),
          );
        assert.ok(
          columns.every((e) => e.count === (e.engine ? 1 : 2)),
          JSON.stringify({ lang, engine, columns }),
        );
      }
      if (issue.length) problems.push({ lang, engine, width, issue });
      if (
        (lang === "zh-CN" && (width === 1200 || width === 2048)) ||
        (lang === "en" && width === 760) ||
        (lang === "ja" && width === 360)
      ) {
        for (const at of ["top", "queue", "bottom"]) {
          if (at === "queue")
            await p
              .locator(".voice-panel-scroll>section")
              .nth(3)
              .scrollIntoViewIfNeeded();
          else
            await p
              .locator(".voice-panel-scroll")
              .evaluate(
                (e, at) => (e.scrollTop = at === "top" ? 0 : e.scrollHeight),
                at,
              );
          await p.screenshot({
            path: `${out}/${lang}-${engine}-${width}-${at}.png`,
            animations: "disabled",
          });
        }
      }
    }
await writeFile(`${out}/layout-issues.json`, JSON.stringify(problems, null, 2));
assert.deepEqual(problems, []);
assert.deepEqual(errors, []);
await b.close();
console.log(
  process.env.VOICE_LAYOUT_DARK_ONLY
    ? "Voice layout: Japanese dark, three engines and three widths passed"
    : "Voice layout: four locales, three engines, normal/intermediate/narrow large controls passed",
);
