import v1114 from '../../docs/releases/1.11.4.md?raw';
import v1113 from '../../docs/releases/1.11.3.md?raw';
import v1112 from '../../docs/releases/1.11.2.md?raw';
import v1111 from '../../docs/releases/1.11.1.md?raw';
import v1110 from '../../docs/releases/1.11.0.md?raw';
import v1102 from '../../docs/releases/1.10.2.md?raw';
import v1101 from '../../docs/releases/1.10.1.md?raw';
import v1100 from '../../docs/releases/1.10.0.md?raw';
import v191 from '../../docs/releases/1.9.1.md?raw';
import v190 from '../../docs/releases/1.9.0.md?raw';
import v150 from '../../docs/releases/1.5.0.md?raw';
import v160 from '../../docs/releases/1.6.0.md?raw';
import v170 from '../../docs/releases/1.7.0.md?raw';
import v171 from '../../docs/releases/1.7.1.md?raw';
import v181 from '../../docs/releases/1.8.1.md?raw';
import v180 from '../../docs/releases/1.8.0.md?raw';
import type { HistoryRelease } from './releaseHistory';

// 已发布版本使用平台发布时间；当前版本在联网后补齐实际发布时间。
export const bundledReleaseHistory: HistoryRelease[] = [
  { version: '1.11.4', publishedAt: '', notes: v1114 },
  { version: '1.11.3', publishedAt: '', notes: v1113 },
  { version: '1.11.2', publishedAt: '', notes: v1112 },
  { version: '1.11.1', publishedAt: '', notes: v1111 },
  { version: '1.11.0', publishedAt: '', notes: v1110 },
  { version: '1.10.2', publishedAt: '', notes: v1102 },
  { version: '1.10.1', publishedAt: '', notes: v1101 },
  { version: '1.10.0', publishedAt: '', notes: v1100 },
  { version: '1.9.1', publishedAt: '', notes: v191 },
  { version: '1.9.0', publishedAt: '', notes: v190 },
  { version: '1.8.1', publishedAt: '', notes: v181 },
  { version: '1.8.0', publishedAt: '', notes: v180 },
  { version: '1.7.1', publishedAt: '2026-12-04T23:36:14Z', notes: v171 },
  { version: '1.7.0', publishedAt: '2026-12-03T17:12:47Z', notes: v170 },
  { version: '1.6.0', publishedAt: '2026-12-02T16:23:13Z', notes: v160 },
  { version: '1.5.0', publishedAt: '2026-11-29T00:59:09Z', notes: v150 },
];
