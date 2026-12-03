import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEventShortcutActions,moveEventShortcutAction} from '../src/events/eventInteractionPolicy.ts';

test('快捷动作接受翻译、复制、上下文和用户主页，保持三项上限及旧配置顺序',()=>{
 assert.deepEqual(normalizeEventShortcutActions(['speak','favorite','mark']),['speak','favorite','mark']);
 for(const action of ['translate','copy','context','profile'])assert.deepEqual(normalizeEventShortcutActions([action]),[action]);
 assert.deepEqual(normalizeEventShortcutActions(['copy','copy','translate','profile','speak']),['copy','translate','profile']);
});
test('跨区拖动移除与插入，满额不替换，空区也能接收',()=>{
 const initial=['speak','favorite','mark'];
 const removed=moveEventShortcutAction(initial,'favorite','available');
 assert.deepEqual(removed,['speak','mark']);assert.deepEqual(initial,['speak','favorite','mark']);
 assert.deepEqual(moveEventShortcutAction(removed,'copy','selected',1),['speak','copy','mark']);
 assert.deepEqual(moveEventShortcutAction(initial,'copy','selected',0),initial);
 assert.deepEqual(moveEventShortcutAction([],'translate','selected',0),['translate']);
 assert.deepEqual(moveEventShortcutAction(initial,'speak','selected',2),['favorite','mark','speak']);
});
