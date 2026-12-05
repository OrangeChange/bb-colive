export interface HistoryRelease {
  version: string;
  publishedAt: string;
  notes: string;
}

type HistoryStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type HistorySource = 'domestic' | 'foreign';
const cacheKey = (source: HistorySource) => `bb-colive-release-history-${source}`;

export function mergeReleaseHistory(...groups: readonly HistoryRelease[][]): HistoryRelease[] {
  const versions = new Map<string, HistoryRelease>();
  for (const release of groups.flat()) {
    const version = release.version.replace(/^v/, '');
    const previous = versions.get(version);
    versions.set(version, {
      version,
      notes: previous?.notes.trim() ? previous.notes : release.notes,
      publishedAt: previous?.publishedAt || release.publishedAt || '',
    });
  }
  return [...versions.values()].sort((a, b) => {
    const left = a.version.split('.').map(Number), right = b.version.split('.').map(Number);
    return right[0] - left[0] || right[1] - left[1] || right[2] - left[2];
  });
}

export function cachedReleaseHistory(source: HistorySource, storage: HistoryStorage): HistoryRelease[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(cacheKey(source)) ?? '[]');
    return Array.isArray(value) ? value.filter((item): item is HistoryRelease =>
      typeof item?.version === 'string' && /^\d+\.\d+\.\d+$/.test(item.version)
      && typeof item.notes === 'string' && typeof item.publishedAt === 'string') : [];
  } catch { return []; }
}

export async function loadReleaseHistory(
  source: HistorySource,
  bundled: HistoryRelease[],
  request: () => Promise<HistoryRelease[]>,
  storage: HistoryStorage,
): Promise<{ releases: HistoryRelease[]; offline: boolean }> {
  const cached = cachedReleaseHistory(source, storage);
  try {
    const remote = await request();
    const releases = mergeReleaseHistory(remote, cached, bundled);
    try { storage.setItem(cacheKey(source), JSON.stringify(mergeReleaseHistory(remote, cached))); } catch { /* 阅读不依赖缓存写入。 */ }
    return { releases, offline: false };
  } catch {
    return { releases: mergeReleaseHistory(cached, bundled), offline: true };
  }
}
