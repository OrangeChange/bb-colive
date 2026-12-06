import { recordOperation } from './operationDiagnostics.ts';
import type { LiveDanmakuRequest } from '../protocol/danmakuSendingModel.ts';
import { MsgType, type DanmakuEvent } from '../protocol/types.ts';

export function createSendDiagnostics(record = recordOperation, now = Date.now) {
  const pending = new Map<string, { request: LiveDanmakuRequest; sender: string; at: number }>();
  const remove = (id: string, reason: string) => { const item = pending.get(id); if (!item) return; pending.delete(id); record('danmaku-sending', 'echo', 'unconfirmed', {requestId:id, roomId:item.request.roomId, reason}); };
  const expire = () => { for (const [id,item] of pending) if (now()-item.at>60_000) remove(id,'timeout'); };
  return {
    begin(request: LiveDanmakuRequest, sender: string) {
      expire(); if(pending.size>=100)remove(pending.keys().next().value!,'capacity');
      const id=crypto.randomUUID();pending.set(id,{request:{...request},sender,at:now()});
      record('danmaku-sending','send','started',{requestId:id,roomId:request.roomId,type:request.kind,hasReference:!!request.replyUid},request.kind==='text'?{text:request.text}:undefined);return id;
    },
    finish(id: string, outcome: string, data: Record<string,unknown> = {}) {
      const item=pending.get(id);record('danmaku-sending','send',outcome,{requestId:id,roomId:item?.request.roomId,...data});
      if(!['sent','unknown'].includes(outcome))pending.delete(id);
    },
    observe(event: Pick<DanmakuEvent,'id'|'msgType'|'roomId'|'user'|'replyTo'|'text'|'emoticon'>) {
      expire();if(event.msgType!==MsgType.Danmu)return;const matches=[...pending].filter(([,p])=>p.request.roomId===event.roomId&&p.sender===event.user?.uid&&(p.request.replyUid??'')===(event.replyTo?.uid??'')&&(p.request.kind==='text'?p.request.text.replace(/[\r\n]+/g,' ').trim()===event.text:p.request.unique===event.emoticon?.unique));
      if(matches.length===1){const[id,p]=matches[0];record('danmaku-sending','echo','candidate',{requestId:id,eventId:event.id,roomId:event.roomId,durationMs:now()-p.at});pending.delete(id);}
      else if(matches.length>1){for(const[id]of matches){record('danmaku-sending','echo','ambiguous',{requestId:id,eventId:event.id,roomId:event.roomId,count:matches.length});pending.delete(id);}}
    },
    clear(reason: string) { for(const id of [...pending.keys()])remove(id,reason); },
  };
}
export const sendDiagnostics = createSendDiagnostics();
