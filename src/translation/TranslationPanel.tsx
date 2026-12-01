import { useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Languages } from 'lucide-react';
import { useUiLanguage } from '../i18n/react.ts';
import { uiText, type UiMessageKey } from '../i18n/index.ts';
import { Button } from '../components/shadcn/button';
import { Input } from '../components/shadcn/input';
import { Textarea } from '../components/shadcn/textarea';
import { SwitchButton } from '../components/SettingsSwitch';
import { SettingsListSelect } from '../components/SettingsListSelect';
import { TRANSLATION_LANGUAGES, translationDisplay, type TranslationOutput, type TranslationProvider, type TranslationMode } from './model.ts';
import { setTranslationSettings, useTranslation } from './store.ts';
import { translateText } from './providers.ts';
import { translationTransport } from './runtime.ts';

export const tr = (key: string, parameters?: Record<string, unknown>) => uiText(`translation.${key}` as UiMessageKey, parameters);
export function translationError(error: unknown) {
  const code = error instanceof Error ? error.message : String(error);
  return tr(['configure','network','timeout','quota','credentials','service','empty','tokens','tooLong','queueFull','storage'].includes(code) ? code : 'service');
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-3"><span className="text-t2">{label}</span><div className="min-w-0 max-w-full">{children}</div></div>;
}
export function TranslationPanel() {
  useUiLanguage();
  const { settings, pending, error } = useTranslation();
  const [key, setKey] = useState('');
  const [notice, setNotice] = useState('');
  const [text, setText] = useState('Hello! Thank you for the stream.');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const languageNames: Record<string, string> = { 'zh-CN':'简体中文', 'zh-TW':'繁體中文', en:'English', ja:'日本語', ko:'한국어', es:'Español', fr:'Français', de:'Deutsch', ru:'Русский', pt:'Português' };
  const languages = TRANSLATION_LANGUAGES.map(value => ({ value, label: languageNames[value] }));
  const modes = ['original','bilingual','translated'].map(value => ({ value, label: tr(value) }));
  const section = 'space-y-4 rounded-xl border border-line bg-surface p-4';
  async function test() {
    setBusy(true); setResult(''); setNotice('');
    try { setResult(await translateText(text, settings.target, settings, translationTransport)); }
    catch (error) { setNotice(translationError(error)); }
    finally { setBusy(false); }
  }
  return <section className="min-h-0 flex-1 overflow-y-auto p-4 text-t1">
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="flex items-center gap-2 text-lg font-semibold"><Languages className="size-5" />{tr('title')}</h1>
      <div className={section}>
        <Field label={tr('auto')}><SwitchButton label={tr('auto')} checked={settings.enabled} onChange={() => setTranslationSettings({ enabled: !settings.enabled })} /></Field>
        <p className="text-sm text-t3">{tr('privacy')}</p>
        <Field label={tr('source')}><SettingsListSelect ariaLabel={tr('source')} value={settings.source} options={[{ value:'auto', label:tr('detect') }, ...languages]} onChange={source => setTranslationSettings({ source })} /></Field>
        <Field label={tr('target')}><SettingsListSelect ariaLabel={tr('target')} value={settings.target} options={languages} onChange={target => setTranslationSettings({ target })} /></Field>
        <Field label={tr('engine')}><SettingsListSelect ariaLabel={tr('engine')} value={settings.provider} options={['MyMemory','LibreTranslate','Gemini','OpenAI'].map(label => ({ value:label.toLowerCase(), label:label === 'OpenAI' ? tr('openaiCompatible') : label }))} onChange={provider => { const next = settings.services?.[provider as TranslationProvider]; setTranslationSettings({ provider: provider as TranslationProvider, endpoint:next?.endpoint ?? '', model:next?.model ?? '', services:{ ...settings.services, [settings.provider]:{endpoint:settings.endpoint,model:settings.model} } }); setKey(''); setNotice(''); }} /></Field>
        {settings.provider === 'mymemory' ? <p className="text-sm text-t3">{tr('freeHint')}</p> : <>
          <label className="block space-y-2"><span>{tr('endpoint')}</span><Input aria-label={tr('endpoint')} value={settings.endpoint} placeholder={settings.provider === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' : settings.provider === 'libretranslate' ? 'http://localhost:5000' : 'https://api.example.com/v1'} onChange={event => setTranslationSettings({ endpoint:event.target.value })} /></label>
          {['gemini','openai'].includes(settings.provider) && <label className="block space-y-2"><span>{tr('model')}</span><Input aria-label={tr('model')} value={settings.model} onChange={event => setTranslationSettings({ model:event.target.value })} /></label>}
          <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 space-y-2"><span>{tr('key')}</span><Input type="password" autoComplete="off" aria-label={tr('key')} value={key} onChange={event => setKey(event.target.value)} /></label><Button disabled={!key.trim()} onClick={() => { void invoke('translation_save_key', { provider:settings.provider, key }).then(() => { setKey(''); setNotice(tr('keySaved')); }).catch(error => setNotice(translationError(error))); }}>{tr('saveKey')}</Button></div>
          <p className="text-sm text-t3">{tr('keyHint')}</p>
        </>}
      </div>
      <div className={section}>
        <h2 className="font-semibold">{tr('displays')}</h2>
        <Field label={`${tr("windows")} · ${tr("separate")}`}><SwitchButton label={tr("separate")} checked={settings.separateWindows} onChange={() => setTranslationSettings({ separateWindows: !settings.separateWindows })} /></Field>
        {(settings.separateWindows ? ['main','display','gift','gift-only','superchat','guard','obs','review'] as TranslationOutput[] : ['main','display','obs','review'] as TranslationOutput[]).map(output => {
          const display = translationDisplay(settings, output);
          const update = (patch: Partial<typeof display>) => setTranslationSettings({ outputs: { ...settings.outputs, [output]: { ...display, ...patch } } });
          return <div key={output} className="flex flex-wrap items-center justify-between gap-2"><span className="text-t2">{tr(output === "display" && !settings.separateWindows ? "windows" : output)}</span><div className="flex max-w-full flex-wrap gap-2"><SettingsListSelect ariaLabel={`${tr(output)} ${tr('target')}`} options={languages} value={display.language} onChange={language => update({ language })} /><SettingsListSelect ariaLabel={`${tr(output)} ${tr('displays')}`} options={modes} value={display.mode} onChange={mode => update({ mode:mode as TranslationMode })} /></div></div>;
        })}
        <p className="text-sm text-t3">{tr('savedHint')}</p>
        <Field label={tr('speech')}><SettingsListSelect ariaLabel={tr('speech')} value={settings.speech} options={modes.filter(option => option.value !== 'bilingual')} onChange={speech => setTranslationSettings({ speech:speech as 'original' | 'translated' })} /></Field>
        <p className="text-sm text-t3">{tr('speechHint')}</p>
      </div>
      {['gemini','openai'].includes(settings.provider) && <details className={section}><summary className="cursor-pointer font-semibold">{tr('advanced')}</summary><p className="text-sm text-t3">{tr('llmHint')}</p><label className="block space-y-2"><span>{tr('glossary')}</span><Textarea value={settings.glossary} onChange={event => setTranslationSettings({ glossary:event.target.value })} /></label><label className="block space-y-2"><span>{tr('prompt')}</span><Textarea value={settings.prompt} onChange={event => setTranslationSettings({ prompt:event.target.value })} /></label></details>}
      <div className={section}><h2 className="font-semibold">{tr('status')}</h2><p className="text-sm text-t2">{tr('pending', { count:pending })}</p>{error && <p role="alert" className="text-sm text-danger">{translationError(error)}</p>}<p className="text-sm text-t3">{tr('testHint')}</p><Textarea aria-label={tr('input')} value={text} onChange={event => setText(event.target.value)} /><Button disabled={busy || !text.trim()} onClick={() => void test()}>{tr('test')}</Button>{notice && <p role="status" className="break-words text-sm text-t2">{notice}</p>}{result && <p lang={settings.target} className="whitespace-pre-wrap break-words rounded-lg bg-raised p-3">{result}</p>}</div>
    </div>
  </section>;
}
