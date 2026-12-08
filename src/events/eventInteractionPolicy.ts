export const EVENT_SHORTCUT_ACTIONS = ["speak", "filter", "favorite", "mark", "reply", "translate", "copy", "context", "profile", "mute", "block", "admin"] as const;
export const MAX_EVENT_SHORTCUT_ACTIONS = 3;
export type EventShortcutAction = (typeof EVENT_SHORTCUT_ACTIONS)[number];
export const DEFAULT_EVENT_SHORTCUT_ACTIONS: EventShortcutAction[] = ["speak", "favorite", "mark"];

export function moveEventShortcutAction(value: readonly EventShortcutAction[], action: EventShortcutAction, destination: "selected" | "available", index = value.length): EventShortcutAction[] {
  return moveEventAction(value,action,destination,index,MAX_EVENT_SHORTCUT_ACTIONS);
}

export function moveEventAction<T extends EventMenuAction>(value:readonly T[],action:T,destination:"selected"|"available",index=value.length,limit=Infinity):T[]{
  const next = value.filter(item => item !== action);
  if (destination === "available") return next;
  if (next.length >= limit) return [...value];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, action);
  return next;
}

export const normalizeEventShortcutActions = (value: unknown): EventShortcutAction[] => {
  if (!Array.isArray(value)) return [...DEFAULT_EVENT_SHORTCUT_ACTIONS];
  const result: EventShortcutAction[] = [];
  for (const action of value) {
    if (!EVENT_SHORTCUT_ACTIONS.includes(action as EventShortcutAction)) continue;
    if (result.includes(action as EventShortcutAction)) continue;
    result.push(action as EventShortcutAction);
    if (result.length === MAX_EVENT_SHORTCUT_ACTIONS) break;
  }
  return result;
};


export const EVENT_MENU_ACTIONS=['reply','profile','speak','translate','copy','filter','context','nickname','favorite','mark','effect','mute','block','admin'] as const;
export type EventMenuAction=(typeof EVENT_MENU_ACTIONS)[number];
export const DEFAULT_COMMON_EVENT_MENU_ACTIONS:EventMenuAction[]=['reply','profile','speak','translate','copy','filter','context','nickname'];
export function normalizeCommonEventMenuActions(value:unknown):EventMenuAction[]{
 if(!Array.isArray(value))return [...DEFAULT_COMMON_EVENT_MENU_ACTIONS];
 return value.filter((v,i)=>EVENT_MENU_ACTIONS.includes(v)&&value.indexOf(v)===i);
}
export function normalizeMoreEventMenuActions(value:unknown,common:readonly EventMenuAction[]):EventMenuAction[]{
 const requested=Array.isArray(value)?normalizeCommonEventMenuActions(value):[];
 return [...requested.filter(id=>!common.includes(id)),...EVENT_MENU_ACTIONS.filter(id=>!common.includes(id)&&!requested.includes(id))];
}
export function moveEventMenuAction(common:readonly EventMenuAction[],more:readonly EventMenuAction[],action:EventMenuAction,destination:'common'|'more',index:number){
 const nextCommon=common.filter(id=>id!==action),nextMore=normalizeMoreEventMenuActions(more,common).filter(id=>id!==action),target=destination==='common'?nextCommon:nextMore;
 target.splice(Math.max(0,Math.min(index,target.length)),0,action);
 return {commonMenuActions:nextCommon,moreMenuActions:nextMore};
}
export function splitEventMenuActions<T extends {id:string}>(actions:readonly T[],common:readonly EventMenuAction[],more?:readonly EventMenuAction[]){
 const order=normalizeMoreEventMenuActions(more,common);
 return {common:common.flatMap(id=>actions.filter(a=>a.id===id)),more:actions.filter(a=>!common.some(id=>id===a.id)).sort((a,b)=>{const index=(id:string)=>{const n=order.findIndex(v=>v===id);return n<0?order.length:n};return index(a.id)-index(b.id)})};
}
