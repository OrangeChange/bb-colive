import test from 'node:test';
import assert from 'node:assert/strict';
import {uiSearchText,getUiLanguage} from '../src/i18n/index.ts';

test('内容显示搜索兼容旧称并覆盖四语，不切换当前界面语言',()=>{
 const language=getUiLanguage();
 const terms=uiSearchText('settingsPanel.title23','settingsPanel.contentDisplayKeywords');
 for(const term of ['内容显示','弹幕内容','事件内容','彈幕內容','danmaku content','event content','表示内容','弾幕の内容'])assert(terms.includes(term),term);
 assert.equal(getUiLanguage(),language);
});
