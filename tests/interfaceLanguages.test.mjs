import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import * as messages from "../src/i18n/index.ts";

test("界面语言可切换，参数和中文默认值保持原样", () => {
  assert.equal(typeof messages.setUiLanguage, "function");
  try {
    assert.equal(messages.getUiLanguage(), "zh-CN");
    messages.setUiLanguage("en");
    assert.equal(messages.uiText("common.cancel"), "Cancel");
    assert.equal(messages.uiText("common.personalBroadcast"), "Custom audio");
    assert.ok(messages.uiText("themePackageCodec.decodeThemePackage", { name: "$&{name}.png" }).includes("$&{name}.png"));
    messages.setUiLanguage("ja");
    assert.equal(messages.uiText("common.cancel"), "キャンセル");
    messages.setUiLanguage("zh-Hant");
    assert.equal(messages.uiText("common.apply"), "套用");
    messages.setUiLanguage("unsupported");
    assert.equal(messages.getUiLanguage(), "zh-CN");
  } finally { messages.setUiLanguage("zh-CN"); }
});

test("固定选项的已有引用随语言切换更新", async () => {
  assert.equal(typeof messages.setUiLanguage, "function");
  const { SETTINGS_SECTIONS } = await import("../src/components/settingsNavigation.ts");
  try {
    assert.equal(SETTINGS_SECTIONS.find(x => x.id === "review").label, "回看");
    messages.setUiLanguage("en");
    assert.equal(SETTINGS_SECTIONS.find(x => x.id === "review").label, "History");
    assert.ok(Object.keys(SETTINGS_SECTIONS).length > 0);
  } finally { messages.setUiLanguage("zh-CN"); }
});

test("切换语言保留兼容主题的注册选择器及身份标识", async () => {
  const { OPENLIVE_CAPABILITY: capability } = await import("../src/compat/openlive/theme.ts");
  const selectors = JSON.stringify(capability.eventSelectorsByPlacement);
  const source = JSON.stringify(capability.sourceEventSelectorsByPlacement);
  const identityPriority = [...capability.identityPriority];
  try {
    messages.setUiLanguage("en");
    assert.equal(capability.identityLabels.streamer, "Streamer");
    assert.equal(JSON.stringify(capability.eventSelectorsByPlacement), selectors);
    messages.setUiLanguage("ja");
    assert.equal(JSON.stringify(capability.sourceEventSelectorsByPlacement), source);
    assert.deepEqual(capability.identityPriority, identityPriority);
    assert.equal(capability.identityLabels.streamer, "配信者");
  } finally { messages.setUiLanguage("zh-CN"); }
});

test("独立更新窗口可读取界面语言，安装计划传递所选语言", () => {
  const helper = fs.readFileSync("src-tauri/src/updates/helper.rs", "utf8");
  const commands = fs.readFileSync("src-tauri/src/updates/commands.rs", "utf8");
  assert.match(helper, /generate_handler!\[[\s\S]*crate::get_ui_language/);
  assert.match(helper, /set_language\(plan\.ui_language/);
  assert.match(commands, /plan\.ui_language = Some\(crate::ui_messages::language\(\)/);
});

test("短文案保留历史含义并区分总数与未读消息", () => {
  try {
    messages.setUiLanguage("en");
    assert.equal(messages.uiText("common.review"), "History");
    assert.equal(messages.uiText("settings.language"), "Language");
    assert.equal(messages.uiText("reviewOwnerList.ReviewOwnerList"), "Streamer history");
    assert.equal(messages.uiText("reviewFavoritesPanel.ReviewFavoritesPanel3"), "");
    assert.equal(messages.uiText("eventList.EventList4"), " new");
    assert.equal(messages.uiText("partitionColumn.REGION_LABEL.superChat.emptyLabel"), "No Super Chats");
    messages.setUiLanguage("ja");
    assert.equal(messages.uiText("common.review"), "履歴");
    assert.equal(messages.uiText("reviewOwnerList.ReviewOwnerList"), "配信者の履歴");
    assert.equal(messages.uiText("settings.language"), "言語");
  } finally { messages.setUiLanguage("zh-CN"); }
});

test("安装器提供四种语言，交互安装保存语言而静默更新保留偏好", () => {
  const config = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8"));
  assert.deepEqual(config.bundle.windows.nsis.languages, ["SimpChinese", "TradChinese", "English", "Japanese"]);
  assert.equal(config.bundle.windows.nsis.displayLanguageSelector, true);
  const hooks = fs.readFileSync("src-tauri/installer-hooks.nsh", "utf8");
  assert.match(hooks, /NSIS_HOOK_POSTINSTALL/);
  assert.match(hooks, /\$UpdateMode <> 1/);
  assert.match(hooks, /IfNot.*Silent/);
  for (const language of ["zh-CN", "zh-Hant", "en", "ja"]) assert.ok(hooks.includes(language));
  assert.ok(hooks.includes("ui-language.json"));
});

test("上下文短选项区分固定配色与档位，并保留基础档边界说明", () => {
  try {
    messages.setUiLanguage("en");
    assert.equal(messages.uiText("settingsPanel.options.label9"), "Unit price");
    assert.equal(messages.uiText("nativePriceGradientControls.options.label"), "Fixed");
    assert.equal(messages.uiText("nativePriceGradientControls.fixedColor"), "Fixed color");
    assert.equal(messages.uiText("nativePriceGradientControls.options.label3"), "Base tier");
    assert.match(messages.uiText("nativePriceGradientControls.baseTierHint"), /below next tier/);
    messages.setUiLanguage("ja");
    assert.equal(messages.uiText("reviewSearchControls.options.label2"), "イベント合計");
    assert.equal(messages.uiText("nativePriceGradientControls.options.label"), "固定");
    assert.equal(messages.uiText("nativePriceGradientControls.fixedColor"), "固定配色");
    assert.match(messages.uiText("nativePriceGradientControls.baseTierHint"), /次の帯未満/);
    messages.setUiLanguage("zh-CN");
    assert.equal(messages.uiText("settingsPanel.options.label9"), "按单件价格");
  } finally { messages.setUiLanguage("zh-CN"); }
});


test("语音和本地音频解析失败前缀提供四语文案", () => {
  const expected = {
    'zh-CN': ['解析语音音频失败', '解析本地音频文件失败'],
    'zh-Hant': ['解析語音音訊失敗', '解析本機音訊檔案失敗'],
    en: ['Failed to decode speech audio', 'Failed to decode the local audio file'],
    ja: ['音声データを解析できませんでした', 'ローカル音声ファイルを解析できませんでした'],
  };
  try {
    for (const [language, labels] of Object.entries(expected)) {
      messages.setUiLanguage(language);
      assert.equal(messages.uiText('backend.lib.tts_decode_failed'), labels[0]);
      assert.equal(messages.uiText('backend.lib.local_audio_decode_failed'), labels[1]);
    }
  } finally {messages.setUiLanguage('zh-CN');}
});
