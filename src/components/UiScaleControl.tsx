import {useState} from 'react';
import {useGeneralSettings,MIN_UI_SCALE,MAX_UI_SCALE} from '../generalSettings.ts';
import {useUiLanguage} from '../i18n/react.ts';
import {uiText} from '../i18n/index.ts';
import {Slider} from './shadcn/slider';

export function UiScaleControl(){
  useUiLanguage();
  const scale=useGeneralSettings(state=>state.uiScale);
  const setScale=useGeneralSettings(state=>state.setUiScale);
  const [draft,setDraft]=useState<number|null>(null);
  const percentage=draft??Math.round(scale*100);
  return <label className="settings-slider-row" data-settings-search="ui-scale">
    <span className="flex items-center justify-between ui-type-control text-t2">
      <span>{uiText('settingsPanel.SettingsPanel4')}</span>
      <span className="font-mono text-t1">{percentage}%</span>
    </span>
    <Slider min={MIN_UI_SCALE*100} max={MAX_UI_SCALE*100} step={5} value={[percentage]}
      onValueChange={([value])=>setDraft(value)}
      onValueCommit={([value])=>{setScale(value/100);setDraft(null)}}
      onPointerUp={()=>setDraft(null)}
      onPointerCancel={()=>setDraft(null)}
      onLostPointerCapture={()=>setDraft(null)}
      aria-label={uiText('settingsPanel.aria_label18')}/>
  </label>;
}
