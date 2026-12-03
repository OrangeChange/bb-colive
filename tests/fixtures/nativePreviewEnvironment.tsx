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

const samples = [...createStylePreviewDesignEvents('混合流'), ...nativeEventSamples.filter(sample => sample.handling === 'row').map(sample => sample.event)];
function Fixture() {
  const [state, setState] = useState({ theme: 'native-default', width: 260, font: 24, dark: false });
  const [context, setContext] = useState<StylePreviewContext>('live');
  Object.assign(window, { setPreviewEnvironment: setState, setPreviewTranslation: (value: StylePreviewContext) => {
    useTranslation.setState({ settings: { ...useTranslation.getState().settings, enabled: true, autoEvents: {}, target: 'en', outputs: { main: { mode: 'original' }, display: { mode: 'translated' }, obs: { mode: 'translated' }, review: { mode: 'translated' } } } });
    setContext(value);
  } });
  const document = createBuiltinNativeTheme(state.theme);
  document.settings = { ...document.settings, display: { ...document.settings.display, baseFontSize: state.font, showTimestamp: true } };
  const projection = projectNativeTheme(document);
  const payload = {
    context, mode: 'all' as const, events: samples,
    previewMotion: 'static' as const, previewCss: projection.css,
    eventStyleSettings: projection.settings, displayPreferences: projection.display,
    eventFontSize: state.font, windowEventFontSize: state.font,
  };
  return <div style={{ display: 'flex', gap: 32 }}>
    <div id="actual" className={state.dark ? 'dark' : 'light'} style={{ width: state.width, height: 700 }}>
      <style>{projection.css}</style><StylePreviewArea {...payload} />
    </div>
    <div id="preview" style={{ width: state.width, height: 700 }}>
      <NativeStylePreviewSurface title="preview" payload={payload} previewScheme={state.dark ? 'dark' : 'light'} />
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
