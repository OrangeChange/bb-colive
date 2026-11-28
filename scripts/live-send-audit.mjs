/** 原生 IPC 和回调只读观察，发送守卫限定已批准的房间、正文和回复目标。 */
export function installLiveSendAudit(approved) {
  if (window.liveSendAudit) throw new Error('Send audit already active');
  const records=new Map(),preparing=new Map(),executing=new Map();
  window.liveSendAudit={
    observeIpc(message){
      const {cmd,payload}=message;
      if(cmd==='prepare_live_http'&&payload.request.kind==='send'){
        const body=new TextDecoder().decode(Uint8Array.from(payload.request.body));
        const value=name=>body.match(new RegExp('name="'+name+'"\\r\\n\\r\\n([\\s\\S]*?)\\r\\n'))?.[1];
        const record={roomId:value('roomid'),text:value('msg'),replyMatchesSelf:value('reply_mid')===approved.replyUid};
        record.allowed=record.roomId===approved.roomId&&record.text===approved.text&&record.replyMatchesSelf;
        if(!record.allowed){message.cmd='plugin:app|identifier';message.payload={};return;}
        preparing.set(message.callback,record);
      }
      if(cmd==='execute_live_http'&&records.has(payload.rid)){
        const record=records.get(payload.rid);record.executeCount++;executing.set(message.callback,record);
      }
    },
    observeCallback(id,data){
      if(preparing.has(id)){records.set(data,{rid:data,...preparing.get(id),executeCount:0});preparing.delete(id);}
      if(executing.has(id)){const record=executing.get(id);record.httpStatus=data.status;try{record.code=JSON.parse(data.body).code}catch{}executing.delete(id);}
    },
    snapshot:()=>[...records.values()].map(record=>({...record})),
    dispose(){delete window.liveSendAudit;},
  };
}

export async function attachLiveSendAudit(page,approved){
  const cdp=await page.context().newCDPSession(page),breakpoints=[];
  let installed=false;
  const dispose=async()=>{
    try{for(const breakpointId of breakpoints)await cdp.send('Debugger.removeBreakpoint',{breakpointId});}
    finally{try{if(installed)await page.evaluate(()=>window.liveSendAudit?.dispose());}finally{await cdp.detach();}}
  };
  try{
    await page.evaluate(installLiveSendAudit,approved);installed=true;
    await cdp.send('Debugger.enable');
    for(const [name,condition] of [['ipc','(window.liveSendAudit.observeIpc(message),false)'],['runCallback','(window.liveSendAudit.observeCallback(id,data),false)']]){
      const fn=await cdp.send('Runtime.evaluate',{expression:`window.__TAURI_INTERNALS__.${name}`});
      breakpoints.push((await cdp.send('Debugger.setBreakpointOnFunctionCall',{objectId:fn.result.objectId,condition})).breakpointId);
    }
    return{snapshot:()=>page.evaluate(()=>window.liveSendAudit.snapshot()),dispose};
  }catch(error){await dispose();throw error;}
}
