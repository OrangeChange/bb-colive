import { useEffect, useState } from 'react';
import { Button } from './shadcn/button';
import { Checkbox } from './shadcn/checkbox';
import { UiSelect } from './ui/Select';
import { uiText } from '../i18n/index';
import { useUiLanguage } from '../i18n/react';
import { diagnosticCollection, DIAGNOSTIC_SCOPES, type DiagnosticScope } from '../diagnostics/collection';
import { startDiagnosticCollection, stopDiagnosticCollection, diagnosticCollectionHistory } from '../diagnostics/collectionRuntime';
import type { DiagnosticExportSelection } from '../diagnostics/diagnosticBridge';
import type { IssueMarker } from '../diagnostics/diagnosticTypes';

export function DiagnosticCollectionControls({ markers, onSelection }: { markers: readonly IssueMarker[]; onSelection: (value: DiagnosticExportSelection) => void }) {
  useUiLanguage();
  const [collection, setCollection] = useState(diagnosticCollection.snapshot());
  const [scopes, setScopes] = useState<DiagnosticScope[]>(() => diagnosticCollection.snapshot()?.scopes ?? ['scene']);
  const [range, setRange] = useState(() => diagnosticCollection.snapshot() ? 'collection' : '24h');
  const [includeDetails, setIncludeDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const collections = diagnosticCollectionHistory();
  if (collection && !collections.some(item => item.id === collection.id)) collections.push(collection);
  useEffect(() => diagnosticCollection.subscribe(() => setCollection(diagnosticCollection.snapshot())), []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    const marker = markers.find(item => item.id === range);
    const selected = range === 'collection' ? collection : collections.find(item => item.id === range);
    onSelection(selected ? { from: selected.startedAt, to: selected.endedAt ?? selected.deadline, collectionId: selected.id, includeDetails, collection: { scopes: selected.scopes, state: selected.state, reason: selected.reason, bytes: selected.bytes } }
      : marker ? { from: marker.markedAt - 120000, to: marker.markedAt + 180000 } : {});
  }, [range, collection, includeDetails, markers, onSelection]);
  const run = async () => {
    if (!scopes.length) { setError(uiText('diagnostics.capture.chooseScope')); return; }
    setBusy(true); setError('');
    try {
      if (collection?.state === 'collecting') await stopDiagnosticCollection();
      else { await startDiagnosticCollection(scopes); setRange('collection'); setIncludeDetails(false); }
    } catch { setError(uiText('diagnostics.capture.failed')); }
    finally { setBusy(false); }
  };
  const active = collection?.state === 'collecting';
  return <section className="mt-4 min-w-0 space-y-3" aria-labelledby="diagnostic-capture-title">
    <h3 id="diagnostic-capture-title" className="ui-type-section-title">{uiText('diagnostics.capture.title')}</h3>
    <fieldset disabled={active || busy} className="min-w-0">
      <legend className="ui-type-control text-t2 mb-2">{uiText('diagnostics.capture.scope')}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        <label className="flex items-center gap-2 ui-type-control"><Checkbox checked={scopes.length === DIAGNOSTIC_SCOPES.length} onCheckedChange={value => setScopes(value ? [...DIAGNOSTIC_SCOPES] : [])} />{uiText('diagnostics.capture.all')}</label>
        {DIAGNOSTIC_SCOPES.map(scope => <label key={scope} className="flex items-center gap-2 ui-type-control"><Checkbox checked={scopes.includes(scope)} onCheckedChange={value => setScopes(current => value ? [...current, scope] : current.filter(item => item !== scope))} />{uiText(`diagnostics.scope.${scope}`)}</label>)}
      </div>
    </fieldset>
    <p className="ui-type-meta text-t2">{uiText('diagnostics.capture.contents')}</p>
    {active ? <p className="ui-type-control text-t2">{uiText('diagnostics.capture.remaining', { seconds: Math.max(0, Math.ceil(((collection?.deadline ?? now) - now) / 1000)) })}</p> : collection ? <p role="status" className="ui-type-control text-t2">{uiText(`diagnostics.capture.reason.${collection.reason ?? 'interrupted'}`)}</p> : null}
    {error && <p role="alert" className="ui-type-control text-danger">{error}</p>}
    <Button type="button" disabled={busy} onClick={() => void run()}>{uiText(active ? 'diagnostics.capture.stop' : 'diagnostics.capture.start')}</Button>
    <label className="block ui-type-control text-t2" htmlFor="diagnostic-export-range">{uiText('diagnostics.capture.exportRange')}</label>
    <UiSelect id="diagnostic-export-range" ariaLabel={uiText('diagnostics.capture.exportRange')} value={range} onValueChange={setRange} options={[
      { value: '24h', label: uiText('diagnostics.capture.recent') },
      ...(collection ? [{value:'collection',label:uiText('diagnostics.capture.current')}] : []),
      ...collections.filter(item => item.id !== collection?.id).reverse().map(item => ({value:item.id,label:new Date(item.startedAt).toLocaleString()})),
      ...markers.map(marker => ({value:marker.id,label:new Date(marker.markedAt).toLocaleTimeString()})),
    ]} />
    {(range === 'collection' || collections.some(item => item.id === range)) && <label className="flex items-center gap-2 ui-type-control"><Checkbox checked={includeDetails} onCheckedChange={value => setIncludeDetails(value === true)} />{uiText('diagnostics.capture.includeDetails')}</label>}
  </section>;
}
