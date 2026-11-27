import test from 'node:test';
import assert from 'node:assert/strict';
import * as medals from '../src/compat/sharedFeedMedals.ts';
const box = {left:20,top:30,right:80,bottom:50,width:60,height:20};
function fixture() {
  const view = {innerWidth:300,innerHeight:200,getComputedStyle:()=>({overflowX:'visible',overflowY:'visible'})};
  const doc = {defaultView:view};
  const host = {nodeType:1,ownerDocument:doc,isConnected:true,parentElement:null,matches:()=>false};
  const node = {nodeType:1,ownerDocument:doc,isConnected:true,parentElement:host,matches:s=>s.includes('.fans-medal'),getBoundingClientRect:()=>box};
  return {host,node};
}
test('粉丝牌可由跨 realm 的 ShadowRoot 事件路径定位',()=>{
  const {host,node}=fixture();
  assert.equal(medals.compatibleMedalFromEvent({composedPath:()=>[node,host]},host),node);
  assert.equal(medals.compatibleMedalFromEvent({target:host},host),null);
});
test('粉丝牌锚点直接使用缩放后的 DOM 坐标，卸载或滚出裁剪区后失效',()=>{
  const {host,node}=fixture();
  assert.deepEqual(medals.compatibleMedalAnchorRect(node),box);
  node.isConnected=false;
  assert.equal(medals.compatibleMedalAnchorRect(node),null);
  node.isConnected=true;
  host.getBoundingClientRect=()=>({left:0,top:100,right:300,bottom:200});
  host.ownerDocument.defaultView.getComputedStyle=()=>({overflowX:'hidden',overflowY:'auto'});
  assert.equal(medals.compatibleMedalAnchorRect(node),null);
});
