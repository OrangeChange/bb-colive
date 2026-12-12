import React from 'react';
import { createRoot } from 'react-dom/client';
import { useObsEventTransitions } from '../../src/obs/useObsEventTransitions.ts';
import { DEFAULT_EVENT_WINDOW_PREFERENCES } from '../../src/windows/eventWindowPreferences.ts';

const prefs = { ...DEFAULT_EVENT_WINDOW_PREFERENCES, capacity: 1, display: { ...DEFAULT_EVENT_WINDOW_PREFERENCES.display, eventAnimationPreset: 'fade', eventAnimationDurationMs: 200 } };
window.__commits = [];
window.offscreen = new Set();
function Surface({ events, removed = [], animated = [] }) {
  const result = useObsEventTransitions(events, prefs, removed, animated, window.offscreen);
  React.useLayoutEffect(() => { window.__commits.push(result.events.map(e => e.id).join(',')); });
  return React.createElement('div', null, result.events.map(e => React.createElement('span', { key: e.id, 'data-removing': result.removingEventIds.has(e.id) }, `${e.id}:${e.text}`)));
}
const root = createRoot(document.getElementById('root'));
window.__render = (events, removed = [], animated = []) => root.render(React.createElement(Surface, { events, removed, animated }));
