import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FanMedalBadge } from '../../src/components/FanMedalBadge';
import { CompatibleEventRenderer } from '../../src/compat/CompatibleEventRenderer';
import { createLaplaceSharedFeed } from '../../src/compat/laplace/LaplaceSharedFeed';
import { createOpenLiveSharedFeed } from '../../src/compat/openlive/OpenLiveSharedFeed';
import { createBlivechatSharedFeed } from '../../src/compat/blivechat/BlivechatSharedFeed';
import { DEFAULT_LAPLACE_SETTINGS } from '../../src/compat/laplace/settings';
import { DEFAULT_OPENLIVE_SETTINGS } from '../../src/compat/openlive/settings';
import { DEFAULT_BLIVECHAT_SETTINGS } from '../../src/compat/blivechat/settings';
import { createCustomThemeDocument } from '../../src/themes/themeTypes';
import type { DanmakuEvent } from '../../src/protocol/types';
import '../../src/App.css';
import '../../src/eventStyle.css';

const medal = { name: '测试牌', level: 25, anchorName: '所属主播', isLighted: true };
const event: DanmakuEvent = { id: 'medal', roomId: 1, ts: Date.now(), msgType: 0, text: '测试消息', user: { uid: '99', uname: '观众', guardLevel: 0, medal } };
const context = { target: 'live' as const, targetId: 'live', roomId: '1', placement: 'main' as const, displayScale: 1 };
const renderers = [
  ['laplace', createLaplaceSharedFeed, DEFAULT_LAPLACE_SETTINGS],
  ['blivechat-open', createOpenLiveSharedFeed, DEFAULT_OPENLIVE_SETTINGS],
  ['blivechat', createBlivechatSharedFeed, DEFAULT_BLIVECHAT_SETTINGS],
].map(([mode, factory, settings]) => {
  const document = { ...createCustomThemeDocument({ themeId: String(mode), mode: mode as 'laplace', name: String(mode), author: '', version: '1' }), settings: { ...settings as object, showMedal: true, showMedalLightenedOnly: false } };
  return { mode: String(mode), render: (factory as typeof createLaplaceSharedFeed)({ document, context } as never, 1) };
});
function Fixture() {
  const [visible, setVisible] = useState(true);
  return <><button id="outside">其他控件</button><button id="page" onClick={() => setVisible(v => !v)}>切换页面</button>{visible && <>
    <section data-mode="native" className="event-area" style={{ height: 140, overflow: 'auto', padding: 16 }}>
      <FanMedalBadge medal={medal} interactive /><FanMedalBadge medal={{ ...medal, name: '第二块' }} interactive /><div style={{ height: 300 }} />
    </section>
    {renderers.map(({ mode, render }) => {
      const Boundary = render.feedBoundary!;
      return <section key={mode} data-mode={mode} style={{ height: 150, margin: 8, transform: 'translateY(0px)' }}><Boundary padding={0} scale={1} tailIds={[]}><div className="event-area" style={{ height: 140, overflow: 'auto' }}>
        {[0, 1].map(i => <CompatibleEventRenderer key={i} event={{ ...event, id: `${mode}-${i}` }} render={render} fallback={null} />)}<div style={{ height: 300 }} />
      </div></Boundary></section>;
    })}
  </>}</>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={new QueryClient()}><Fixture /></QueryClientProvider>);
