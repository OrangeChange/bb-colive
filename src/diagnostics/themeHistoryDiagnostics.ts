import { recordOperation } from './operationDiagnostics.ts';
import { parse } from 'postcss';
export function recordCodeHistory(action: 'undo'|'redo', text: string, data: {requestId:string;revision:number;mode:string;layer:string}) {
  let valid=true;try{parse(text);}catch{valid=false;}
  recordOperation('event-personalization',`editor-${action}`,'changed',{...data,sourceLength:text.length,valid});
}
