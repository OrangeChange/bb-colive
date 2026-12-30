import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const compiled=buildSync({stdin:{contents:'export {UpdateReleaseNotes} from "./src/updates/UpdateReleaseNotes.tsx";export {setUiLanguage} from "./src/i18n/index.ts";export {selectReleaseNotes} from "./src/updates/releaseNotes.ts";',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react/jsx-runtime']}).outputFiles[0].text;
const mod=new Module(path.resolve('tests/update-notes-render.cjs'));mod.filename=path.resolve('tests/update-notes-render.cjs');mod.paths=Module._nodeModulePaths(process.cwd());mod._compile(compiled,mod.filename);
const notes=fs.readFileSync('docs/releases/1.6.0.md','utf8');

test('1.8.1连接修复与诊断说明按当前语言显示，折叠标签不进入正文', () => {
 const current=fs.readFileSync('docs/releases/1.8.1.md','utf8');
 const markers={'zh-CN':'减少弹幕连接前的等待','zh-Hant':'減少彈幕連線前的等待',en:'Reduces waiting before Danmaku connections',ja:'弾幕接続前の待ち時間を減らし'};
 for(const[language,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes:current}));
  assert(html.includes(marker),language);
  for(const[other,text]of Object.entries(markers))if(other!==language)assert(!html.includes(text),language+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
 }
});

test('1.8.0 更新说明包含四语并按当前语言独立显示', () => {
 const notes=fs.readFileSync('docs/releases/1.8.0.md','utf8');
 const markers={'zh-CN':'新增更新历史','zh-Hant':'新增更新歷史',en:'adds update history',ja:'更新履歴を追加しました'};
 for(const [language,marker] of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes}));
  assert(html.includes(marker),language);
  for(const [other,text] of Object.entries(markers))if(other!==language)assert(!html.includes(text),`${language} contains ${other}`);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
  assert(html.includes(`lang="${language}"`));
 }
});
test('当前发布说明只显示当前界面语言，不泄露折叠标签或其他语言',()=>{
 const markers={'zh-CN':'直播间管理','zh-Hant':'直播間管理',en:'Room management',ja:'ルーム管理'};
 for(const[lang,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(lang);const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes}));
  assert(html.includes(marker),lang);for(const[other,text]of Object.entries(markers))if(other!==lang)assert(!html.includes(text),lang+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));assert(html.includes('lang="'+lang+'"'));
 }
});
test('1.7.0 发布说明按四种界面语言显示且移除折叠格式',()=>{
 const current=fs.readFileSync('docs/releases/1.7.0.md','utf8');
 const markers={'zh-CN':'事件翻译','zh-Hant':'事件翻譯',en:'Event translation',ja:'イベント翻訳'};
 for(const[lang,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(lang);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes:current}));
  assert(html.includes(marker),lang);
  for(const[other,text]of Object.entries(markers))if(other!==lang)assert(!html.includes(text),lang+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
  assert(html.includes('lang="'+lang+'"'));
 }
});
test('缺少译文时只回退一份介绍，旧版单语言内容保持完整',()=>{
 const select=mod.exports.selectReleaseNotes;
 assert.deepEqual(select('旧版介绍\r\n- 修复问题','en'),{text:'旧版介绍\n- 修复问题',language:'zh-CN'});
 assert.deepEqual(select('中文介绍\n<details>\n<summary>English</summary>\nEnglish notes\n</details>','ja'),{text:'中文介绍',language:'zh-CN'});
 assert.deepEqual(select('## English\nEnglish only\n## 日本語\n日本語のみ','zh-Hant'),{text:'English only',language:'en'});
});
test('语言标题和普通折叠内容正确归属，代码内的语言标记不分区',()=>{
 const select=mod.exports.selectReleaseNotes;
 const body='## 简体中文\n中文介绍\n## English\nEnglish notes\n<details>\n<summary>Changes</summary>\n- **Fix**\n</details>\n```html\n<summary>日本語</summary>\n```';
 assert.equal(select(body,'en').text,'English notes\n### Changes\n- **Fix**\n```html\n<summary>日本語</summary>\n```');
});


test('1.7.1 发布说明按当前语言显示数值控件修复',()=>{
 const notes=fs.readFileSync('docs/releases/1.7.1.md','utf8');
 const markers={'zh-CN':'修复样式编辑器','zh-Hant':'修復樣式編輯器',en:'Fixes numeric inputs',ja:'スタイルエディターの数値入力'};
 for(const[language,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes}));
  assert(html.includes(marker),language);
  for(const[other,text]of Object.entries(markers))if(other!==language)assert(!html.includes(text),language+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
 }
});


test('1.9.0发布说明按当前语言独立显示', () => {
 const current=fs.readFileSync('docs/releases/1.9.0.md','utf8');
 const markers={'zh-CN':'新增多封面与房间管理','zh-Hant':'新增多封面與房間管理',en:'Adds multiple-cover and Room management',ja:'複数カバーとルーム管理を追加し'};
 for(const[language,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes:current}));
  assert(html.includes(marker),language);
  for(const[other,text]of Object.entries(markers))if(other!==language)assert(!html.includes(text),language+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
 }
});

test('1.9.1发布说明按当前语言独立显示', () => {
 const current=fs.readFileSync('docs/releases/1.9.1.md','utf8');
 const markers={'zh-CN':'改善高频事件下的现场滚动','zh-Hant':'改善大量事件湧入時的現場捲動',en:'Scrolling is smoother in the live feed',ja:'イベントが集中したときのスクロール'};
 for(const[language,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes:current}));
  assert(html.includes(marker),language);
  for(const[other,text]of Object.entries(markers))if(other!==language)assert(!html.includes(text),language+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
 }
});

for(const [version,markers] of [
 ['1.10.0',{'zh-CN':'新增「余音线稿」','zh-Hant':'新增「餘音線稿」',en:'Two new native themes',ja:'ネイティブテーマに「余韻の線画」'}],
 ['1.10.1',{'zh-CN':'高流量直播间','zh-Hant':'高流量直播間',en:'Events scroll more smoothly',ja:'イベントが多い配信'}],
 ['1.11.4',{'zh-CN':'礼物数量与收益','zh-Hant':'禮物數量與收益',en:'Gift counts and revenue',ja:'ギフト数と収益'}],
 ['1.11.3',{'zh-CN':'取色器与诊断','zh-Hant':'選色器與診斷',en:'Color picker and diagnostics',ja:'カラーピッカーと診断'}],
 ['1.11.2',{'zh-CN':'主题显示与诊断','zh-Hant':'主題顯示與診斷',en:'Themes and diagnostics',ja:'テーマ表示と診断'}],
 ['1.11.1',{'zh-CN':'开播与直播间','zh-Hant':'開播與直播間',en:'Going live',ja:'配信開始と配信ルーム'}],
 ['1.11.0',{'zh-CN':'随机排列事件','zh-Hant':'隨機排列事件',en:'Random event placement',ja:'イベントのランダム配置'}],
 ['1.10.2',{'zh-CN':'修复回看沿用','zh-Hant':'修正回看沿用',en:'local history showed',ja:'前回の配信タイトル'}]
]) test(`${version}发布说明按当前语言独立显示`, () => {
 const current=fs.readFileSync(`docs/releases/${version}.md`,'utf8');
 for(const[language,marker]of Object.entries(markers)){
  mod.exports.setUiLanguage(language);
  const html=renderToStaticMarkup(React.createElement(mod.exports.UpdateReleaseNotes,{notes:current}));
  assert(html.includes(marker),language);
  for(const[other,text]of Object.entries(markers))if(other!==language)assert(!html.includes(text),language+' contains '+other);
  assert(!/&lt;\/?(?:details|summary)/i.test(html));
 }
});
