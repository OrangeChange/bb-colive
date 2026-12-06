import { useEffect, useState, type ReactNode } from 'react';
import { UiSelect } from './ui/Select';
import { Button } from './shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from './shadcn/dialog';
import { uiText } from '../i18n/index';
import { useUiLanguage } from '../i18n/react';
import { diagnosticCollection, DIAGNOSTIC_SCOPES } from '../diagnostics/collection';
import { startDiagnosticCollection, stopDiagnosticCollection } from '../diagnostics/collectionRuntime';
import { selectDiagnosticExport } from '../diagnostics/exportSelection';
import type { DiagnosticExportSelection } from '../diagnostics/diagnosticBridge';
import type { IssueMarker } from '../diagnostics/diagnosticTypes';

export function DiagnosticCollectionControls({ markers, onExport, markAction, directoryAction, noteAction, disabled = false, exporting = false }: {
  markers: readonly IssueMarker[]; onExport: (mode: '24h' | 'full', selection: DiagnosticExportSelection) => void;
  markAction: ReactNode; directoryAction: ReactNode; noteAction?: ReactNode; disabled?: boolean; exporting?: boolean;
}) {
  useUiLanguage();
  const [collection, setCollection] = useState(diagnosticCollection.snapshot());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [range, setRange] = useState('auto');
  const [now, setNow] = useState(Date.now());
  useEffect(() => diagnosticCollection.subscribe(() => setCollection(diagnosticCollection.snapshot())), []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const selected = selectDiagnosticExport(markers, collection, now);
  const hasCollection = !!collection && now - collection.startedAt < 3 * 86400000;
  const effectiveRange = range === 'collection' && !hasCollection ? 'auto' : range;
  const exportCurrent = () => {
    if (effectiveRange === 'full') onExport('full', {});
    else if (effectiveRange === 'recent') onExport('24h', {});
    else if (effectiveRange === 'collection' && collection) onExport('24h', {
      from: collection.startedAt, to: collection.endedAt ?? now, collectionId: collection.id,
      collection: { scopes: collection.scopes, state: collection.state, reason: collection.reason, bytes: collection.bytes },
    });
    else onExport('24h', selected.selection);
  };
  const active = collection?.state === 'collecting';
  const showEnded = collection?.state === 'complete' && (collection.reason === 'manual'
    ? now - (collection.endedAt ?? 0) < 3000
    : selected.kind !== 'recent');
  const run = async () => {
    setBusy(true); setError('');
    try {
      if (active) await stopDiagnosticCollection();
      else await startDiagnosticCollection([...DIAGNOSTIC_SCOPES]);
      setNow(Date.now());
      setConfirm(false);
    } catch { setError(uiText('diagnostics.capture.failed')); }
    finally { setBusy(false); }
  };
  return <div className="diagnostic-collection-controls">
    <div className="diagnostic-record-actions">
      {markAction}
      <Button variant="outline" type="button" disabled={disabled || busy} onClick={() => active ? void run() : setConfirm(true)}>{uiText(active ? 'diagnostics.capture.stop' : 'diagnostics.capture.start')}</Button>
    </div>
    <div className="diagnostic-export-row">
      <UiSelect ariaLabel={uiText('diagnostics.range.label')} className="diagnostic-range-select" disabled={disabled || busy}
        selectedLabel={effectiveRange === 'auto' ? uiText(`diagnostics.range.${selected.kind}`) : undefined}
        value={effectiveRange} onValueChange={setRange} options={[
          {value:'auto', label:uiText('diagnostics.range.auto', {range:uiText(`diagnostics.range.${selected.kind}`)})},
          {value:'recent', label:uiText('diagnostics.capture.recent')},
          ...(hasCollection ? [{value:'collection',label:uiText('diagnostics.range.collection')}] : []),
          {value:'full',label:uiText('diagnostics.range.full')},
        ]} />
      <Button variant="outline" disabled={disabled || busy} onClick={exportCurrent}>{uiText(exporting ? 'diagnosticSettings.DiagnosticSettings16' : 'diagnosticSettings.DiagnosticSettings17')}</Button>
    </div>
    <div className="diagnostic-secondary-actions">
      {directoryAction}
      <span role="status" className="diagnostic-collection-status ui-type-meta text-t2">{active
        ? uiText('diagnostics.capture.remaining', { seconds: Math.max(0, Math.ceil(((collection?.deadline ?? now) - Math.max(now, collection?.startedAt ?? now)) / 1000)) })
        : showEnded ? uiText(`diagnostics.capture.reason.${collection?.reason ?? 'interrupted'}`) : ''}</span>
    </div>
    {noteAction && <div>{noteAction}</div>}
    {error && <p role="alert" className="ui-type-control text-danger">{error}</p>}
    <Dialog open={confirm} onOpenChange={value => { if (!busy) setConfirm(value); }}><DialogContent>
      <DialogTitle>{uiText('diagnostics.capture.start')}</DialogTitle>
      <DialogDescription>{uiText('diagnostics.capture.allContents')}</DialogDescription>
      {error && <p role="alert" className="ui-type-control text-danger">{error}</p>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{uiText('common.cancel')}</Button><Button disabled={busy} onClick={() => void run()}>{uiText('diagnostics.capture.start')}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
