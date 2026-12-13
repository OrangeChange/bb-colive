import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeEventDisplayPreferences,resolveEventDisplayPreferences,DEFAULT_EVENT_DISPLAY_PREFERENCES} from '../src/eventDisplaySettings.ts';
import {stylePreviewAnimation} from '../src/preview/stylePreviewPolicy.ts';
test('主题动画优先默认开启，保留显式关闭',()=>{
 assert.equal(DEFAULT_EVENT_DISPLAY_PREFERENCES.preferThemeAnimation,true);
 assert.equal(normalizeEventDisplayPreferences({}).preferThemeAnimation,true);
 assert.equal(normalizeEventDisplayPreferences({preferThemeAnimation:'true'}).preferThemeAnimation,true);
});
test('软件偏好与预览同步主题动画优先，不受主题旧值覆盖',()=>{
 const software=normalizeEventDisplayPreferences({preferThemeAnimation:false});
 assert.equal(resolveEventDisplayPreferences(DEFAULT_EVENT_DISPLAY_PREFERENCES,software).preferThemeAnimation,false);
 assert.equal(stylePreviewAnimation({displayPreferences:software}).preferThemeAnimation,false);
 assert.equal(resolveEventDisplayPreferences({...software},DEFAULT_EVENT_DISPLAY_PREFERENCES).preferThemeAnimation,true);
});
