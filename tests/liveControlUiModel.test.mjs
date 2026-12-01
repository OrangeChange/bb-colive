import test from 'node:test'
import assert from 'node:assert/strict'
import { cropRectangle, validClip, moveItem, clipPublishRange, syncRoomDraft, dropItem } from '../src/liveControl/ui/model.ts'
test('cover crop keeps 4:3, source bounds and selected offset',()=>{const r=cropRectangle(800,1200,2,1,0);assert.equal(r.width/r.height,4/3);assert.equal(r.x+r.width,800);assert.equal(r.y,0);assert.ok(r.height<1200)})
test('clip respects replay and platform duration limits',()=>{assert.equal(validClip(0,60,120,60),true);for(const [a,b] of [[-1,10],[20,10],[0,121],[0,61],[0,NaN]])assert.equal(validClip(a,b,120,60),false)})
test('startup order moves only requested item and preserves boundaries',()=>{assert.deepEqual(moveItem(['a','b','c'],1,-1),['b','a','c']);assert.deepEqual(moveItem(['a','b'],0,-1),['a','b'])})

test('clip positions become platform absolute timestamps',()=>{assert.deepEqual(clipPublishRange(1796000000,15,75),{startTime:1796000015,endTime:1796000075})})

test('platform refresh updates clean fields while preserving unsaved edits',()=>{const before={roomId:1,title:'old',areaId:2,announcement:'old announcement'},next={roomId:1,title:'new',areaId:3,announcement:'new announcement'};assert.deepEqual(syncRoomDraft(before,before,next),next);assert.deepEqual(syncRoomDraft({...before,title:'draft'},before,next),{...next,title:'draft'});assert.deepEqual(syncRoomDraft({...before,title:'draft'},before,{...next,roomId:2}),{...next,roomId:2})})
test('pointer drop places the chosen item before or after destination',()=>{const items=['a','b','c','d'].map(id=>({id}));assert.deepEqual(dropItem(items,'a','c',false).map(v=>v.id),['b','c','a','d']);assert.deepEqual(dropItem(items,'d','b',true).map(v=>v.id),['a','d','b','c']);assert.deepEqual(dropItem(items,'b','b',false),items)})
