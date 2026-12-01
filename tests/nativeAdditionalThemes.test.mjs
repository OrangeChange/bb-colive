import { readFileSync } from "node:fs";
import {priceBandColor} from "../src/themes/nativePriceGradient.ts";
import test from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import {
  createBuiltinNativeTheme,
  createBuiltinNativeThemes,
} from "../src/themes/nativeBuiltinThemes.ts";
import { mergeThemeIndex } from "../src/themes/themeIndex.ts";
import { composeNativeThemeCss } from "../src/themes/nativeThemeCascade.ts";

test("两个新原生主题使用独立标识，既有主题仍保持原顺序", () => {
  const all = createBuiltinNativeThemes();
  assert.deepEqual(
    all.map((t) => t.themeId),
    [
      "native-default",
      "native-card",
      "native-bubble",
      "native-outline",
      "native-orange",
    ],
  );
  assert.deepEqual(
    mergeThemeIndex(all, []).map((t) => t.themeId),
    all.map((t) => t.themeId),
  );
  for (const id of ["native-outline", "native-orange"]) {
    const theme = createBuiltinNativeTheme(id);
    assert.equal(theme.mode, "native");
    assert.equal(theme.origin, "builtin");
    assert.ok(theme.styles.baseCss.trim());
    assert.equal(theme.styles.customCss, "");
    const layers = [];
    postcss
      .parse(theme.styles.baseCss)
      .walkAtRules("layer", (r) => layers.push(r.params));
    assert.deepEqual([...new Set(layers)], id === "native-orange" ? [] : ["default"]);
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


test("橙子撤回事件保留整组灰化", () => {
  const css = createBuiltinNativeTheme("native-orange").styles.baseCss;
  const base = readFileSync(new URL("../src/eventStyle.css", import.meta.url), "utf8");
  assert.match(base, /\.event\.deleted\s*\{[^}]*filter:\s*grayscale\(1\)/);
  postcss.parse(css).walkDecls("filter", declaration => {
    if (declaration.value.includes("drop-shadow")) {
      for (const selector of declaration.parent.selectors) {
        assert.ok(selector.includes(":not(.deleted)") || selector.includes(".avatar-wrap"));
      }
    }
  });
});


test("橙子主题默认仅使用自身事件间距，其他主题保留默认间距", () => {
  assert.equal(createBuiltinNativeTheme("native-orange").settings.display.eventSpacing, 0);
  for (const id of ["native-default", "native-card", "native-bubble", "native-outline"])
    assert.equal(createBuiltinNativeTheme(id).settings.display.eventSpacing, 4);
});


test("橙子低价SC使用最低SC蓝色，不复用低价礼物底色", () => {
  const model = createBuiltinNativeTheme("native-orange").settings.priceGradient;
  for (const scheme of ["light", "dark"])
    for (const property of ["color", "background"])
      assert.equal(priceBandColor(model, "superchat", "band-0", scheme, property),
        priceBandColor(model, "superchat", "band-1", scheme, property));
  assert.notEqual(priceBandColor(model, "superchat", "band-0", "light", "background"),
    priceBandColor(model, "normal", "band-0", "light", "background"));
});
