import { create } from 'zustand';
import { DEFAULT_TRANSLATION_SETTINGS, translationDisplay, translationKey, translationText, type TranslationSettings, type TranslationResult, type TranslationOutput } from './model.ts';
import type { DanmakuEvent } from '../protocol/types.ts';

export interface TranslationState {
  settings: TranslationSettings;
  results: Record<string, TranslationResult>;
  pending: number;
  error: string;
}
export const useTranslation = create<TranslationState>(() => ({ settings: DEFAULT_TRANSLATION_SETTINGS, results: {}, pending: 0, error: '' }));
export function currentTranslationOutput(): TranslationOutput {
  if (typeof location === 'undefined') return 'main';
  if (typeof document !== 'undefined' && document.documentElement.dataset.obsBrowser) return 'obs';
  const value = new URLSearchParams(location.search).get('window');
  return ['display','gift','gift-only','superchat','guard'].includes(value ?? '') ? value as TranslationOutput : 'main';
}
export function findTranslation(event: DanmakuEvent, output = currentTranslationOutput(), state = useTranslation.getState()) {
  if (!translationText(event)) return undefined;
  const display = translationDisplay(state.settings, output);
  return state.results[translationKey(event, display.language, state.settings)];
}
export function setTranslationSettings(patch: Partial<TranslationSettings>) {
  useTranslation.setState(state => ({ settings: { ...state.settings, ...patch } }));
}
/** 兼容渲染只接收展示副本，归档及事件菜单继续使用原文。 */
export function translatedPresentation(event: DanmakuEvent, output = currentTranslationOutput()): DanmakuEvent {
  const state = useTranslation.getState();
  const result = findTranslation(event, output, state);
  const mode = translationDisplay(state.settings, output).mode;
  if (!result || mode === 'original') return event;
  const original = translationText(event);
  const text = mode === 'translated' ? result.text : `${original}\n${result.text}`;
  return { ...event, text, ...(event.laplace?.event ? { laplace: { ...event.laplace, event: { ...event.laplace.event, message: text, messageTrans: undefined, transMark: 0 } } } : {}), ...(event.sc ? { sc: { ...event.sc, message: text, trans: undefined } } : {}) };
}
