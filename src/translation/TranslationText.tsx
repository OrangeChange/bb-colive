import type { DanmakuEvent } from '../protocol/types.ts';
import { translationDisplay, type TranslationOutput } from './model.ts';
import { currentTranslationOutput, findTranslation, useTranslation } from './store.ts';
import './translation.css';

export function useEventTranslation(event: DanmakuEvent, output: TranslationOutput = currentTranslationOutput()) {
  const state = useTranslation();
  const result = findTranslation(event, output, state);
  const mode = translationDisplay(state.settings, output).mode;
  return { result: mode === 'original' ? undefined : result, mode };
}
export function TranslationText({ event, review = false }: { event: DanmakuEvent; review?: boolean }) {
  const { result } = useEventTranslation(event, review ? 'review' : currentTranslationOutput());
  if (!result) return null;
  const tokens = Object.keys(event.emotes ?? {}).filter(Boolean).sort((a,b) => b.length-a.length);
  const pattern = tokens.length ? new RegExp(`(${tokens.map(token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g') : null;
  const parts = pattern ? result.text.split(pattern) : [result.text];
  return <span className="translation" lang={result.target}>{parts.map((part,index) => {
    const emote = event.emotes?.[part];
    return emote ? <img key={index} className="translation-emote" src={emote.url} alt={part} style={{ aspectRatio: `${emote.width || 1}/${emote.height || 1}` }} /> : part;
  })}</span>;
}
