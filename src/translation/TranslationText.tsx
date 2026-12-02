import { useTranslationOutput } from "./context.ts";
import type { DanmakuEvent } from '../protocol/types.ts';
import { translationDisplay, translationText, type TranslationOutput } from './model.ts';
import { findTranslation, useTranslation } from './store.ts';
import './translation.css';

export function useEventTranslation(event: DanmakuEvent, output?: TranslationOutput) {
  const context = useTranslationOutput();
  output ??= context;
  const state = useTranslation();
  const result = findTranslation(event, output, state);
  const mode = translationDisplay(state.settings, output).mode;
  return { result: mode === 'original' || result?.text===translationText(event) ? undefined : result, mode };
}

export function useEventMessage(event: DanmakuEvent, output?: TranslationOutput) {
  const { result, mode } = useEventTranslation(event, output);
  if (!result || mode !== 'translated') return { message: event, language: undefined };
  return {
    message: { ...event, text: result.text, emoticon: undefined, sc: event.sc ? { ...event.sc, message: result.text } : undefined },
    language: result.target,
  };
}
