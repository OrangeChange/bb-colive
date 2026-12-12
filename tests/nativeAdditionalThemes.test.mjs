import { normalizeNativeThemeDisplaySettings } from "../src/themes/nativeComponentAppearance.ts";
import {priceBandColor} from "../src/themes/nativePriceGradient.ts";
import test from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import {
  createBuiltinNativeTheme,
  createBuiltinNativeThemes,
} from "../src/themes/nativeBuiltinThemes.ts";
import { getUiLanguage, setUiLanguage } from "../src/i18n/index.ts";
import { mergeThemeIndex, themeDisplayName } from "../src/themes/themeIndex.ts";
import { composeNativeThemeCss } from "../src/themes/nativeThemeCascade.ts";
import { renderNativeVisualBlocks } from "../src/themes/nativeManagedCss.ts";
import { reverseSyncNativeVisualCss } from "../src/themes/nativeCssReverseSync.ts";

test("内置主题在列表和编辑器中按界面语言显示，自定义名称保持原样", t => {
  const language = getUiLanguage();
  t.after(() => setUiLanguage(language));
  const themes = createBuiltinNativeThemes();
  const summaries = mergeThemeIndex(themes, []);
  const custom = { ...summaries[1], origin: "custom", themeId: "custom-card", name: "浮光卡片" };
  const names = {
    "zh-CN": ["原生默认", "浮光卡片", "轻语气泡", "文字描边", "橙子气泡", "余音线稿", "手帐贴纸"],
    "zh-Hant": ["原生預設", "浮光卡片", "輕語氣泡", "文字描邊", "橙子氣泡", "餘音線稿", "手帳貼紙"],
    "en": ["Native Default", "Shimmer", "Soft Whisper", "Text Outline", "Orange Bubble", "Ink & Echo", "Journal Stickers"],
    "ja": ["標準", "きらめきカード", "ささやきの吹き出し", "縁取り文字", "オレンジの吹き出し", "余韻の線画", "手帳ステッカー"],
  };
  for (const [locale, expected] of Object.entries(names)) {
    setUiLanguage(locale);
    assert.deepEqual(summaries.map(themeDisplayName), expected);
    assert.deepEqual(themes.map(themeDisplayName), expected);
    assert.equal(themeDisplayName(custom), custom.name);
    assert.deepEqual(themes.map(item => item.metadata.name), names["zh-CN"]);
  }
});

test("内置原生主题使用独立标识，既有主题仍保持原顺序", () => {
  const all = createBuiltinNativeThemes();
  assert.deepEqual(
    all.map((t) => t.themeId),
    [
      "native-default",
      "native-card",
      "native-bubble",
      "native-outline",
      "native-orange",
      "native-sound",
      "native-sticker",
    ],
  );
  assert.deepEqual(
    mergeThemeIndex(all, []).map((t) => t.themeId),
    all.map((t) => t.themeId),
  );
  for (const id of ["native-outline", "native-orange", "native-card", "native-bubble", "native-sound", "native-sticker"]) {
    const theme = createBuiltinNativeTheme(id);
    assert.equal(theme.mode, "native");
    assert.equal(theme.origin, "builtin");
    assert.ok(theme.styles.baseCss.trim());
    assert.equal(theme.styles.customCss, "");
    const layers = [];
    postcss
      .parse(theme.styles.baseCss)
      .walkAtRules("layer", (r) => layers.push(r.params));
    assert.deepEqual(layers, []);
    assert.doesNotMatch(
      theme.styles.baseCss,
      /display\s*:\s*contents|!important/,
    );
    assert.ok(
      composeNativeThemeCss(theme).includes(
        "@layer theme, utilities, base, default, config, custom;",
      ),
    );
  }
});

test("橙子身份色使用原生完整身份类，不增加解析身份选择器", () => {
  const css = createBuiltinNativeTheme("native-orange").styles.baseCss;
  for (const selector of [
    ".guard-level-1",
    ".guard-level-2",
    ".guard-level-3",
    ".streamer",
    ".mod",
  ])
    assert.ok(css.includes(selector), selector);
  assert.doesNotMatch(
    css,
    /event-identity-|event-role-|event--|user-type--|price-alt/,
  );
});


test("橙子撤回事件保留阴影与整组灰化", () => {
  const css = createBuiltinNativeTheme("native-orange").styles.baseCss;
  const recalled = [];
  postcss.parse(css).walkDecls("filter", declaration => {
    if (declaration.parent.selectors.some(selector => selector.includes(".deleted"))) {
      assert.match(declaration.value, /drop-shadow\(.+\) grayscale\(1\)$/);
      recalled.push(...declaration.parent.selectors);
    }
  });
  assert.deepEqual(recalled, [".type-chat.deleted", ".event-row.type-superchat.deleted"]);
});


test("橙子主题默认仅使用自身事件间距，其他主题保留默认间距", () => {
  assert.equal(createBuiltinNativeTheme("native-orange").settings.display.eventSpacing, 0);
  for (const id of ["native-default", "native-card", "native-bubble", "native-outline"])
    assert.equal(createBuiltinNativeTheme(id).settings.display.eventSpacing, 4);
});


test("橙子礼物、盲盒和SC共用第0档紫色，30元起使用蓝色", () => {
  const theme = createBuiltinNativeTheme("native-orange");
  const model = theme.settings.priceGradient;
  for (const scheme of ["light", "dark"]) {
    for (const kind of ["normal", "blind", "superchat"]) {
      assert.equal(priceBandColor(model, kind, "band-0", scheme, "background"), "rgb(66, 52, 79)");
      assert.equal(priceBandColor(model, kind, "band-1", scheme, "background"), "rgb(42, 96, 178)");
    }
    assert.equal(priceBandColor(model, "superchat", "band-0", scheme, "color"), "rgb(66, 52, 79)");
  }
  const css = postcss.parse(theme.styles.baseCss);
  const band = css.nodes.find(node => node.selector === ".price-tier-band-0");
  assert.equal(band.nodes.find(node => node.prop === "--bg1").value, "rgb(66, 52, 79)");
  assert.equal(band.nodes.find(node => node.prop === "--bg2").value, "rgb(234, 226, 241)");
  css.walkRules(".type-superchat .info > .price", rule => {
    assert.ok(!rule.nodes.some(node => node.prop === "font-weight"));
  });
  assert.doesNotMatch(theme.styles.baseCss, /\.type-superchat\.price-tier-band-0/);
});

test("余音线稿和手帐贴纸按各自的七档价格配色，关闭后移除分档颜色", () => {
  for (const id of ["native-sound", "native-sticker"]) {
    const theme = createBuiltinNativeTheme(id);
    const model = theme.settings.priceGradient;
    assert.equal(model.preset, id.slice("native-".length));
    const css = composeNativeThemeCss(theme);
    for (const scheme of ["light", "dark"]) {
      const colors = model.bands.map(band => priceBandColor(model, "normal", band.id, scheme, "color"));
      assert.equal(new Set(colors).size, 7);
      for (const color of colors) assert.ok(css.includes(`--price-color: ${color}`));
    }
    theme.settings.display.usePriceGradient = false;
    assert.doesNotMatch(composeNativeThemeCss(theme), /--price-(tier-background-)?color:/);
  }
});

test("余音线稿的礼物原图开关随主题保存，副本独立", () => {
  const display = createBuiltinNativeTheme("native-sound").settings.display;
  assert.deepEqual(display.layout, { kind: "signature", originalGift: false });
  display.layout.originalGift = true;
  assert.deepEqual(normalizeNativeThemeDisplaySettings(display).layout, display.layout);
  assert.equal(createBuiltinNativeTheme("native-sound").settings.display.layout.originalGift, false);
  assert.equal(createBuiltinNativeTheme("native-default").settings.display.layout, undefined);
});

test("手帐贴纸的圆贴留白与图片宽度同步，反向编辑保留相对尺寸", () => {
  const { settings } = createBuiltinNativeTheme("native-sticker");
  const width = { source: "custom", value: { mode: "base-relative", ratio: 3 } };
  const images = [
    ["giftImage", "--gift-icon-size"],
    ["eventIcon", "--event-icon-width"],
    ["honorWatermark", "--honor-icon-width"],
  ];
  for (const [part] of images) settings.visualModel.common[`all|all|${part}`] = { width };
  const css = renderNativeVisualBlocks(settings).join("\n");
  for (const [, variable] of images) assert.ok(css.includes(`${variable}: calc(`));
  const result = reverseSyncNativeVisualCss(css, {}, settings);
  assert.deepEqual(result.diagnostics, []);
  assert.deepEqual(result.model.common, settings.visualModel.common);
  assert.equal(result.unmanagedCss.trim(), "");
});

test("手帐贴纸的弹幕署名默认关闭，切换不改变其他事件的用户名", () => {
  const display = createBuiltinNativeTheme("native-sticker").settings.display;
  assert.equal(display.showUsername, true);
  assert.deepEqual(display.layout, { kind: "sticker", chatUsername: false });
  display.layout.chatUsername = true;
  const saved = normalizeNativeThemeDisplaySettings(display);
  assert.deepEqual(saved.layout, display.layout);
  assert.equal(saved.showUsername, true);
});
