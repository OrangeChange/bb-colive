import { validTranslationResult } from "./resultValidation.ts";
import {projectEventFields,eventCopy,eventTranslationMarkerKey,eventTranslationKeys} from './eventFields.ts';
import { useMemo } from 'react';
import { create } from 'zustand';
import { DEFAULT_TRANSLATION_SETTINGS, automaticTranslationEnabled, translationConfigKey, translationDisplay, translationKey, translationText, type TranslationSettings, type TranslationResult, type TranslationOutput } from './model.ts';
import {MsgType,type DanmakuEvent } from '../protocol/types.ts';

export interface TranslationState {
  settings: TranslationSettings;
  results: Record<string, TranslationResult>;
  pending: number;
  error: string;
  limitedUntil: number;
}
export const useTranslation = create<TranslationState>(() => ({ settings: DEFAULT_TRANSLATION_SETTINGS, results: {}, pending: 0, error: '', limitedUntil:0 }));
export function currentTranslationOutput(): TranslationOutput {
  if (typeof location === 'undefined') return 'main';
  if (typeof document !== 'undefined' && document.documentElement.dataset.obsBrowser) return 'obs';
  const value = new URLSearchParams(location.search).get('window');
  return ['display','gift','gift-only','superchat','guard'].includes(value ?? '') ? value as TranslationOutput : 'main';
}
export function eventTranslationSelector(event: DanmakuEvent) {
  let keys: string[] = [];
  let selected: Pick<TranslationState, 'settings' | 'results'> | undefined;
  return ({ settings, results }: TranslationState) => {
    const previous = selected;
    if (previous?.settings !== settings) keys = eventTranslationKeys(event, settings);
    else if (keys.every(key => previous.results[key] === results[key])) return previous;
    const matches: TranslationState['results'] = {};
    for (const key of keys) if (results[key]) matches[key] = results[key];
    selected = { settings, results: matches };
    return selected;
  };
}
export function useEventTranslationState(event: DanmakuEvent) {
  return useTranslation(useMemo(() => eventTranslationSelector(event), [event]));
}
export function findTranslation(event: DanmakuEvent, output = currentTranslationOutput(), state: Pick<TranslationState, 'settings' | 'results'> = useTranslation.getState()) {
  if (!translationText(event)) return undefined;
  const display = translationDisplay(state.settings, output);
  return validTranslationResult(state.results[translationKey(event, display.language, state.settings)], [event.user?.uname, event.replyTo?.uname, event.broadcaster?.uname, ...Object.keys(event.emotes ?? {})].filter((name): name is string => Boolean(name)));
}
export function setTranslationSettings(patch: Partial<TranslationSettings>) {
  useTranslation.setState(state => {
    const settings = {...state.settings, ...patch};
    const changed = translationConfigKey(settings) !== translationConfigKey(state.settings) || settings.target !== state.settings.target;
    return {settings,error:'',limitedUntil:changed ? 0 : state.limitedUntil};
  });
}
export function hasEventTranslation(event: DanmakuEvent, output = currentTranslationOutput(), state = useTranslation.getState()) {
  return Boolean(findTranslation(event, output, state) || state.results[eventTranslationMarkerKey(event, state.settings.target, state.settings)]);
}
/** 兼容渲染只接收展示副本，归档及事件菜单继续使用原文。 */
export function translatedPresentation(event: DanmakuEvent, output = currentTranslationOutput()): DanmakuEvent {
  const state = useTranslation.getState();
  const result = findTranslation(event, output, state);
  const mode = translationDisplay(state.settings, output).mode;
  if(mode==='original')return event;
  if(!result){
    let projected=projectEventFields(event,state,output);
    const copy=(text:string)=>eventCopy(text,state,output,event);
    if([MsgType.Interact,MsgType.EntryEffect].includes(projected.msgType))projected={...projected,text:copy(projected.text ?? '')};
    if(projected.laplace?.event && (automaticTranslationEnabled(state.settings, event) || projected!==event || state.results[eventTranslationMarkerKey(event,state.settings.target,state.settings)])){
      const source={...projected.laplace.event};
      if(projected.gift){source.giftName=projected.gift.name;source.message=projected.gift.name;if(source.blindGift)source.blindGift={...source.blindGift,name:projected.gift.blindGiftName,original_gift_name:projected.gift.blindGiftName,gift_action:copy('开出')};}
      if(projected.guard){source.toastName=copy(projected.guard.level===3?'总督':projected.guard.level===2?'提督':'舰长');source.toastAmountUnit=copy(projected.guard.unit ?? '月');source.toastAction=copy(projected.guard.action ?? '开通');}
      if(projected.lottery){source.rewardName=projected.lottery.awardName;source.giftName=projected.lottery.giftName;source.requirement=projected.lottery.requireText;if(Array.isArray(source.list) && projected.msgType===MsgType.RedPocketStart)source.list=projected.lottery.awards?.map(award=>({gift_id:award.id,gift_name:award.name,num:award.count})) ?? source.list;}
      if([MsgType.Warning,MsgType.CutOff,MsgType.RoomLock,MsgType.RoomChange,MsgType.Interact].includes(projected.msgType))source.message=projected.text ?? source.message;
      projected={...projected,laplace:{...projected.laplace,event:source}};
    }
    return projected;
  }
  const original = translationText(event);
  const text = mode === 'translated' ? result.text : `${original}\n${result.text}`;
  return { ...event, text, ...(event.laplace?.event ? { laplace: { ...event.laplace, event: { ...event.laplace.event, message: text, messageTrans: undefined, transMark: 0 } } } : {}), ...(event.sc ? { sc: { ...event.sc, message: text, trans: undefined } } : {}) };
}
