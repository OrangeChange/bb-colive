import test from 'node:test';
import assert from 'node:assert/strict';
import { GiftMergeIndex, mergeGiftInto } from '../src/events/giftMerge.ts';
import { MsgType } from '../src/protocol/types.ts';
const gift=(id,extra={})=>({id,roomId:1,ts:1000,msgType:MsgType.Gift,user:{uid:'1',uname:'甲'},gift:{id:1,name:'礼物',count:1,priceRmb:3,totalRmb:3,paymentRmb:3},...extra});
test('连击索引保留不同ID、迟到总结、无ID及盲盒升级语义',()=>{
 const sequence=[gift('a',{comboId:'one'}),gift('b',{comboId:'two'}),gift('c',{comboId:'one'}),gift('d',{comboId:'one',ts:20000,isComboUpdate:true,gift:{id:1,count:8,totalRmb:24,paymentRmb:24}}),gift('e',{comboId:'one',ts:21000}),gift('f',{ts:22000}),gift('g',{ts:22001}),gift('h',{comboId:'blind',ts:23000}),gift('i',{comboId:'blind',ts:23001,gift:{id:1,count:1,blindGiftName:'盲盒',blindPriceRmb:2,blindHitPriceRmb:3}}),gift('j',{comboId:'blind',ts:23002,gift:{id:1,count:1,blindGiftName:'盲盒',blindPriceRmb:2,blindHitPriceRmb:3}})];
 const plain=[],indexed=[],index=new GiftMergeIndex();
 for(const event of sequence){const a=mergeGiftInto(plain,event),b=mergeGiftInto(indexed,event,index);if(!a)plain.push(event);if(!b){indexed.push(event);index.add(event,indexed.length-1)}assert.deepEqual(indexed,plain);assert.equal(Boolean(a),Boolean(b));}
});

test('交错连击更新旧行不改变无ID礼物的最近行',()=>{
 const rows=[],lookup=new GiftMergeIndex();
 for(const ev of [gift('a',{comboId:'one'}),gift('b',{comboId:'two',ts:1001}),gift('c',{comboId:'one',ts:1002}),gift('d',{ts:1003})]){
  if(!mergeGiftInto(rows,ev,lookup)){rows.push(ev);lookup.add(ev,rows.length-1)}
 }
 assert.deepEqual(rows.map(e=>[e.id,e.gift.count]),[['a',2],['b',2]]);
});
