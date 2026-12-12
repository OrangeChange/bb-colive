import '../../src/App.css';
import '../../src/components/nativeThemeEditor.css';
import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { NativeStylePreviewSurface } from '../../src/components/NativeStylePreviewSurface';
import { StylePreviewArea } from '../../src/components/StylePreviewArea';
import { createBuiltinNativeTheme } from '../../src/themes/nativeBuiltinThemes';
import { projectNativeTheme } from '../../src/themes/nativeThemeProjection';
import { createStylePreviewDesignEvents } from '../../src/components/stylePreviewEvents';
import { nativeEventSamples } from './nativeEventSamples';
import type { StylePreviewContext } from '../../src/components/stylePreviewContext';
import { useTranslation } from '../../src/translation/store';
import { translationKey, translationText } from '../../src/translation/model';
import { EventRow } from '../../src/components/EventRow';

const samples = [...createStylePreviewDesignEvents('混合流'), ...nativeEventSamples.filter(sample => sample.handling === 'row').map(sample => sample.event)];
function Fixture() {
  const [state, setState] = useState({ theme: 'native-default', width: 260, font: 24, dark: false, arrangement: undefined as import('../../src/events/eventArrangement').EventArrangement | undefined,
    playback: undefined as { playing: boolean; speed: number; preferTheme: boolean } | undefined });
  const [context, setContext] = useState<StylePreviewContext>('live');
  Object.assign(window, { setPreviewEnvironment: setState, setPreviewBilingual: () => {
    const settings = { ...useTranslation.getState().settings, target: 'en', outputs: { main: { mode: 'bilingual' as const }, obs: { mode: 'bilingual' as const } } };
    const results = Object.fromEntries(samples.filter(event => translationText(event)).map(event => {
      const key = translationKey(event, 'en', settings);
      return [key, { key, eventKey: String(event.id), source: translationText(event), target: 'en', text: 'Thank you for the wonderful stream. Looking forward to seeing you again tomorrow!', createdAt: Date.now() }];
    }));
    useTranslation.setState({ settings, results });
    setContext('live');
  }, setPreviewTranslation: (value: StylePreviewContext) => {
    useTranslation.setState({ settings: { ...useTranslation.getState().settings, enabled: true, autoEvents: {}, target: 'en', outputs: { main: { mode: 'original' }, display: { mode: 'translated' }, obs: { mode: 'translated' }, review: { mode: 'translated' } } } });
    setContext(value);
  } });
  const document = createBuiltinNativeTheme(state.theme);
  document.settings = { ...document.settings, display: { ...document.settings.display, baseFontSize: state.font, showTimestamp: true } };
  const projection = projectNativeTheme(document);
  const payload = {
    context: state.arrangement ? 'obs' as const : context, mode: 'all' as const,
    events: state.playback ? samples.filter(event => event.msgType === 0).slice(0, 2) : samples,
    previewMotion: state.playback ? 'simulation' as const : 'static' as const, previewCss: projection.css,
    previewPlaying: state.playback?.playing, previewSpeed: state.playback?.speed,
    arrangement: state.arrangement,
    eventStyleSettings: projection.settings, displayPreferences: state.playback
      ? { ...projection.display, preferThemeAnimation: state.playback.preferTheme, eventAnimationDurationMs: 300 }
      : projection.display,
    eventFontSize: state.font, windowEventFontSize: state.font,
  };
  return <div style={{ display: 'flex', gap: 32 }}>
    <div id="actual" className={state.dark ? 'dark' : 'light'} style={{ width: state.width, height: 700 }}>
      <style>{projection.css}</style><StylePreviewArea {...payload} />
    </div>
    <div id="preview" style={{ width: state.width, height: 700 }}>
      <NativeStylePreviewSurface title="preview" payload={payload} previewScheme={state.dark ? 'dark' : 'light'} />
    </div>
    <div id="paid-user-probe" className="event-area" style={{ position: 'absolute', top: 1800, width: state.width }}><EventRow ev={samples.find(event => event.msgType === 1)!} liveLayout eventFontSize={state.font} displayPreferences={projection.display} eventStyleSettings={projection.settings} onUserFilter={() => { Object.assign(window, { usernameActivated: Number((window as any).usernameActivated ?? 0) + 1 }); }} /></div>
    <div style={{ position: 'absolute', top: 900, width: state.width }} className={state.dark ? 'dark' : 'light'}>
      {[true, false].map(interactive => <div key={String(interactive)} id={interactive ? 'interactive-reply' : 'passive-reply'} className="event-area theme-surface live" style={{ '--event-font-size': `${state.font}px` } as React.CSSProperties}>
        <div className="event-list"><EventRow ev={samples.find(event => event.replyTo)!} liveLayout showTime eventFontSize={state.font} displayPreferences={projection.display} eventStyleSettings={projection.settings} onUserFilter={interactive ? () => { Object.assign(window, { replyActivated: Number((window as any).replyActivated ?? 0) + 1 }); } : undefined} /></div>
      </div>)}
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
