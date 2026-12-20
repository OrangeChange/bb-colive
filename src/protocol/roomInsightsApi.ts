import { recordOperation } from '../diagnostics/operationDiagnostics.ts'
import { BILI_HEADERS, encWbi, keyFromUrl, type NavData } from './api'
import { liveHttp } from './liveDanmakuTransport'
import {
  normalizeContribution, normalizeGuardPage, normalizeOverview, guardSortType,
  type RawContribution, type RawGuardPage, type RawRoomOverview, type GuardSort,
} from './roomInsights'

type Endpoint = 'nav' | 'overview' | 'contribution' | 'guard'

export class InsightError extends Error {
  constructor(readonly errorClass: string, readonly httpStatus?: number, readonly remoteCode?: number) {
    super(errorClass)
  }
}

export function retryInsight(failures: number, error: unknown) {
  if (failures >= 2 || !(error instanceof InsightError)) return false
  if (error.errorClass === 'http') return error.httpStatus === 408 || (error.httpStatus ?? 0) >= 500
  return ['timeout', 'network', 'connect', 'dns', 'tls', 'read'].includes(error.errorClass)
}

async function readInsight<T>(endpoint: Endpoint, query: string, cookie: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await liveHttp({ kind: 'insights', endpoint, query, headers: { ...BILI_HEADERS, Cookie: cookie } }, signal)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (signal?.aborted || message === 'cancelled') throw new InsightError('cancelled')
    if (message === 'request timed out') throw new InsightError('timeout')
    if (message === 'response read failed') throw new InsightError('read')
    if (['dns', 'connect', 'tls'].includes(message)) throw new InsightError(message)
    throw new InsightError(message === 'network request failed' ? 'network' : 'transport')
  }
  if (!response.ok) throw new InsightError('http', response.status)
  const body = await response.json().catch(() => null)
  if (typeof body?.code !== 'number') throw new InsightError('response', response.status)
  if (body.code !== 0) throw new InsightError('platform', response.status, body.code)
  if (!body.data || typeof body.data !== 'object') throw new InsightError('response', response.status)
  return body.data
}

async function loadInsight<T extends object>(
  action: string, roomId: number, signal: AbortSignal | undefined, load: () => Promise<T>, page?: number,
) {
  const fields = { requestId: crypto.randomUUID(), roomId, page }
  const startedAt = performance.now()
  recordOperation('room-insights', action, 'started', fields)
  try {
    const result = await load()
    signal?.throwIfAborted()
    recordOperation('room-insights', action, 'success', {
      ...fields, durationMs: Math.round(performance.now() - startedAt),
      ...('users' in result && Array.isArray(result.users) ? { count: result.users.length } : { hasData: true }),
    })
    return result
  } catch (error) {
    const failure = signal?.aborted ? new InsightError('cancelled')
      : error instanceof InsightError ? error : new InsightError('response')
    const { errorClass, httpStatus, remoteCode } = failure
    recordOperation('room-insights', action, errorClass === 'cancelled' ? 'cancelled' : 'failure', {
      ...fields, durationMs: Math.round(performance.now() - startedAt), errorClass, httpStatus, remoteCode,
    })
    throw failure
  }
}

export function getRoomOverview(roomId: number, cookie: string, signal?: AbortSignal) {
  return loadInsight('overview', roomId, signal, async () => {
    const nav = await readInsight<NavData>('nav', '', cookie, signal)
    const query = encWbi({ room_id: String(roomId), web_location: '444.8' },
      keyFromUrl(nav.wbi_img.img_url), keyFromUrl(nav.wbi_img.sub_url), Math.floor(Date.now() / 1000))
    const data = await readInsight<RawRoomOverview>('overview', query, cookie, signal)
    if (!data.room_info?.uid || data.room_info.room_id !== roomId) throw new InsightError('response')
    return normalizeOverview(data)
  })
}

export function getContributionRank(roomId: number, uid: number, cookie: string, signal?: AbortSignal) {
  return loadInsight('contribution', roomId, signal, async () => {
    const query = new URLSearchParams({ room_id: String(roomId), ruid: String(uid), page: '1', page_size: '100', type: 'online_rank', switch: 'contribution_rank', platform: 'web' })
    return normalizeContribution(await readInsight<RawContribution>('contribution', query.toString(), cookie, signal), uid)
  })
}

export function getGuardPage(roomId: number, uid: number, page: number, cookie: string, signal?: AbortSignal, sort: GuardSort = 'intimacy') {
  return loadInsight('guard-page', roomId, signal, async () => {
    const query = new URLSearchParams({ roomid: String(roomId), ruid: String(uid), page: String(page), page_size: '20', typ: guardSortType(sort), platform: 'web' })
    return normalizeGuardPage(await readInsight<RawGuardPage>('guard', query.toString(), cookie, signal), uid)
  }, page)
}
