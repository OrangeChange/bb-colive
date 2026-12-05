import v150 from '../../docs/releases/1.5.0.md?raw';
import v160 from '../../docs/releases/1.6.0.md?raw';
import v170 from '../../docs/releases/1.7.0.md?raw';
import v171 from '../../docs/releases/1.7.1.md?raw';
import type { HistoryRelease } from './releaseHistory';

// 发布时间来自正式 GitHub Release 的 published_at，展示时转换为本地日期。
export const bundledReleaseHistory: HistoryRelease[] = [
  { version: '1.7.1', publishedAt: '2026-12-04T23:36:14Z', notes: v171 },
  { version: '1.7.0', publishedAt: '2026-12-03T17:12:47Z', notes: v170 },
  { version: '1.6.0', publishedAt: '2026-12-02T16:23:13Z', notes: v160 },
  { version: '1.5.0', publishedAt: '2026-11-29T00:59:09Z', notes: v150 },
];
