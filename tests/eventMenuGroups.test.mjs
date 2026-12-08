import test from 'node:test';import assert from'node:assert/strict';
import{DEFAULT_COMMON_EVENT_MENU_ACTIONS,normalizeCommonEventMenuActions,moveEventAction,moveEventMenuAction,normalizeMoreEventMenuActions,splitEventMenuActions,normalizeEventShortcutActions}from'../src/events/eventInteractionPolicy.ts';
test('default common menu follows the agreed eight actions and preserves explicit customization',()=>{
 assert.deepEqual(DEFAULT_COMMON_EVENT_MENU_ACTIONS,['reply','profile','speak','translate','copy','filter','context','nickname']);
 assert.deepEqual(normalizeCommonEventMenuActions(undefined),DEFAULT_COMMON_EVENT_MENU_ACTIONS);
 assert.deepEqual(normalizeCommonEventMenuActions([]),[]);
 assert.deepEqual(normalizeCommonEventMenuActions(['mute','copy','mute','bad']),['mute','copy']);
});
test('common actions transfer without a shortcut limit; inline shortcuts retain their limit',()=>{
 const v=[...DEFAULT_COMMON_EVENT_MENU_ACTIONS];assert.deepEqual(moveEventAction(v,'mute','selected',2),[...v.slice(0,2),'mute',...v.slice(2)]);
 assert.deepEqual(moveEventAction(v,'copy','available'),v.filter(x=>x!=='copy'));
 assert.deepEqual(normalizeEventShortcutActions(['mute','block','admin','speak']),['mute','block','admin']);
});

test('grouping orders common actions and leaves unavailable ones absent',()=>{
 const actions=['favorite','mute','copy','speak','mark','admin'].map(id=>({id}));const result=splitEventMenuActions(actions,['copy','profile','speak']);
 assert.deepEqual(result.common.map(x=>x.id),['copy','speak']);assert.deepEqual(result.more.map(x=>x.id),['favorite','mark','mute','admin']);
});

test('More is ordered and transfer preserves both group orders',()=>{
 const common=['reply','copy'],more=normalizeMoreEventMenuActions(['block','mark','favorite'],common);
 assert.deepEqual(more.slice(0,3),['block','mark','favorite']);
 const moved=moveEventMenuAction(common,more,'favorite','more',0);assert.deepEqual(moved.moreMenuActions.slice(0,3),['favorite','block','mark']);assert.deepEqual(moved.commonMenuActions,common);
 const cross=moveEventMenuAction(common,more,'block','common',1);assert.deepEqual(cross.commonMenuActions,['reply','block','copy']);assert(!cross.moreMenuActions.includes('block'));assert.deepEqual(cross.moreMenuActions.slice(0,2),['mark','favorite']);
});
