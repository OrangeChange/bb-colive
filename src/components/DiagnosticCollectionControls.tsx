import { useEffect, useState, type ReactNode } from 'react';
import { Button } from './shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from './shadcn/dialog';
import { uiText } from '../i18n/index';
import { useUiLanguage } from '../i18n/react';
import { diagnosticCollection, DIAGNOSTIC_SCOPES } from '../diagnostics/collection';
import { startDiagnosticCollection, stopDiagnosticCollection } from '../diagnostics/collectionRuntime';
import { selectDiagnosticExport } from '../diagnostics/exportSelection';
import type { DiagnosticExportSelection } from '../diagnostics/diagnosticBridge';
import type { IssueMarker } from '../diagnostics/diagnosticTypes';

export function DiagnosticCollectionControls({ markers, onSelection, markAction, exportAction, disabled = false }: {
  markers: readonly IssueMarker[]; onSelection: (value: DiagnosticExportSelection) => void;
  markAction: ReactNode; exportAction: ReactNode; disabled?: boolean;
}) {
  useUiLanguage();
  const [collection, setCollection] = useState(diagnosticCollection.snapshot());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  useEffect(() => diagnosticCollection.subscribe(() => setCollection(diagnosticCollection.snapshot())), []);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const selected = selectDiagnosticExport(markers, collection, now);
  useEffect(() => { onSelection(selected.selection); }, [collection, markers, now, onSelection]);
  const active = collection?.state === 'collecting';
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
  return <div className="mt-3 min-w-0 space-y-2">
    <div className="diagnostic-export-actions flex min-w-0 flex-wrap gap-2">
      {markAction}
      <Button variant="outline" type="button" disabled={disabled || busy} onClick={() => active ? void run() : setConfirm(true)}>{uiText(active ? 'diagnostics.capture.stop' : 'diagnostics.capture.start')}</Button>
      {exportAction}
    </div>
    {active ? <p role="status" className="ui-type-meta text-t2">{uiText('diagnostics.capture.remaining', { seconds: Math.max(0, Math.ceil(((collection?.deadline ?? now) - Math.max(now, collection?.startedAt ?? now)) / 1000)) })}</p> : collection && selected.kind !== 'recent' ? <p role="status" className="ui-type-meta text-t2">{uiText(`diagnostics.capture.reason.${collection.reason ?? 'interrupted'}`)}</p> : null}
    <p className="ui-type-meta text-t2">{uiText(`diagnostics.export.auto.${selected.kind}`)}{selected.selection.from !== undefined ? ` · ${new Date(selected.selection.from).toLocaleTimeString()}–${new Date(selected.selection.to!).toLocaleTimeString()}` : ''}</p>
    {error && <p role="alert" className="ui-type-control text-danger">{error}</p>}
    <Dialog open={confirm} onOpenChange={value => { if (!busy) setConfirm(value); }}><DialogContent>
      <DialogTitle>{uiText('diagnostics.capture.start')}</DialogTitle>
      <DialogDescription>{uiText('diagnostics.capture.allContents')}</DialogDescription>
      {error && <p role="alert" className="ui-type-control text-danger">{error}</p>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setConfirm(false)}>{uiText('common.cancel')}</Button><Button disabled={busy} onClick={() => void run()}>{uiText('diagnostics.capture.start')}</Button></DialogFooter>
    </DialogContent></Dialog>
  </div>;
}
