import { recordOperation } from '../diagnostics/operationDiagnostics';
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Button } from '../components/shadcn/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '../components/shadcn/dialog';
import { ScrollArea } from '../components/shadcn/scroll-area';
import { UiSelect } from '../components/ui/Select';
import { useUiLanguage } from '../i18n/react';
import { uiText } from '../i18n';
import { useSoftwareUpdate, useUpdatePreferences } from './store';
import { UpdateReleaseNotes } from './UpdateReleaseNotes';
import { bundledReleaseHistory } from './bundledReleaseHistory';
import { cachedReleaseHistory, loadReleaseHistory, mergeReleaseHistory, type HistoryRelease } from './releaseHistory';

function releaseDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function UpdateHistoryDialog({ version }: { version: string }) {
  const language = useUiLanguage();
  const route = useUpdatePreferences(state => state.route);
  const resolvedSource = useSoftwareUpdate(state => state.source);
  const source = route === 'auto' ? resolvedSource : route;
  const [open, setOpen] = useState(false);
  const [releases, setReleases] = useState(bundledReleaseHistory);
  const [selected, setSelected] = useState(version.replace(/^v/, ''));
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setReleases(mergeReleaseHistory(cachedReleaseHistory(source, localStorage), bundledReleaseHistory));
    const requestId = crypto.randomUUID();
    recordOperation('software-updates', 'release-history', 'started', {requestId, source});
    setLoading(true);
    setOffline(false);
    void loadReleaseHistory(source, bundledReleaseHistory,
      () => invoke<HistoryRelease[]>('list_software_releases', { source }), localStorage,
    ).then(result => {
      recordOperation('software-updates', 'release-history', !active ? 'cancelled' : result.offline ? 'offline' : 'success', {requestId, source, cached:result.offline, count:result.releases.length});
      if (!active) return;
      setReleases(result.releases);
      setOffline(result.offline);
      setLoading(false);
    });
    return () => { active = false; };
  }, [open, source, attempt]);
  const current = version.replace(/^v/, '');
  const release = releases.find(item => item.version === selected) ?? releases[0];
  useEffect(() => { if (open && release) recordOperation('software-updates', 'release-history-display', 'success', {version:release.version, language, offline}); }, [open, release?.version, language, offline]);
  const label = (item: HistoryRelease) => `${item.version}${item.version === current ? ` · ${uiText('updates.historyCurrent')}` : ''}`;
  const date = release && releaseDate(release.publishedAt);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="ghost" className="software-update-history-trigger">{uiText('updates.history')}</Button></DialogTrigger>
    <DialogContent className="release-history-dialog" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{uiText('updates.history')}</DialogTitle></DialogHeader>
      <div className="release-history-content">
        <ScrollArea className="release-history-versions">
          <nav aria-label={uiText('updates.historyVersion')}>
            {releases.map(item => <Button key={item.version} type="button" variant="ghost" className="release-history-version" aria-current={release?.version === item.version ? 'true' : undefined} onClick={() => setSelected(item.version)}>
              <span>{item.version}</span>
              {item.version === current && <small>{uiText('updates.historyCurrent')}</small>}
              {releaseDate(item.publishedAt) && <time dateTime={item.publishedAt}>{releaseDate(item.publishedAt)}</time>}
            </Button>)}
          </nav>
        </ScrollArea>
        <div className="release-history-picker"><UiSelect ariaLabel={uiText('updates.historyVersion')} value={release?.version} options={releases.map(item => ({ value: item.version, label: label(item) }))} onValueChange={setSelected}/></div>
        <ScrollArea className="release-history-notes" key={release?.version}>
          {release && <article>
            <h3>{label(release)}</h3>
            {date && <p className="release-history-date"><time dateTime={release.publishedAt}>{uiText('updates.historyDate', { date })}</time></p>}
            {release.notes.trim() ? <UpdateReleaseNotes notes={release.notes}/> : <p>{uiText('updates.historyEmpty')}</p>}
          </article>}
        </ScrollArea>
      </div>
      <div className="release-history-status">
        <p role="status">{loading ? uiText('updates.historyLoading') : offline ? uiText('updates.historyOffline') : ''}</p>
        {offline && <Button type="button" variant="outline" onClick={() => setAttempt(value => value + 1)}>{uiText('updates.historyRetry')}</Button>}
      </div>
    </DialogContent>
  </Dialog>;
}
