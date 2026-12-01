import { createContext, useContext } from 'react';
import type { TranslationOutput } from './model.ts';
import { currentTranslationOutput } from './store.ts';

export const TranslationOutputContext = createContext<TranslationOutput | undefined>(undefined);
export function useTranslationOutput() {
  return useContext(TranslationOutputContext) ?? currentTranslationOutput();
}
