import { recordOperation } from './operationDiagnostics.ts';
export async function copyEventText(text: string, eventId: string, clipboard?: Pick<Clipboard,'writeText'>) {
  if(!text||!clipboard){recordOperation('event-interaction','copy','unavailable',{eventId});return;}
  try{await clipboard.writeText(text);recordOperation('event-interaction','copy','success',{eventId});}
  catch{recordOperation('event-interaction','copy','failure',{eventId,errorClass:'clipboard-write'});}
}
export function recordInteraction(action: string, outcome: string, eventId?: string, data?: Record<string,unknown>) {
  recordOperation('event-interaction',action,outcome,{eventId,...data});
}
