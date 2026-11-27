import React from 'react';
import { createRoot } from 'react-dom/client';
import { UserAvatar } from '../../src/components/UserAvatar';
const source = '/media/native-static/asset-104.png';
createRoot(document.getElementById('root')!).render(<main style={{ display: 'flex', gap: 40, padding: 20 }}>
  <style>{'.user-avatar{display:inline-flex;flex:none}.avatar{flex-shrink:0}'}</style>
  <div data-testid="optimized"><UserAvatar size={24} user={{ avatar: source, guardLevel: 0 }} /></div>
  <div data-testid="reference"><UserAvatar size={24} user={{ avatar: source + '?reference=1', guardLevel: 0 }} /></div>
</main>);
