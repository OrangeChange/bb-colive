import { recordOperation } from '../diagnostics/operationDiagnostics.ts';
import { biliGet, encWbi, getNav, keyFromUrl } from './api'
import {
  normalizeContribution, normalizeGuardPage, normalizeOverview, guardSortType,
  type RawContribution, type RawGuardPage, type RawRoomOverview, type GuardSort,
} from './roomInsights'

const LIVE_API = 'https://api.live.bilibili.com'

export async function getRoomOverview(roomId: number, cookie: string, signal?: AbortSignal) {
  const requestId=crypto.randomUUID(); const startedAt=Date.now();
  recordOperation('room-insights', 'overview', 'started', {requestId, roomId});
  try {
  const nav = await getNav(cookie)
  signal?.throwIfAborted()
  const query = encWbi({ room_id: String(roomId), web_location: '444.8' },
    keyFromUrl(nav.wbi_img.img_url), keyFromUrl(nav.wbi_img.sub_url), Math.floor(Date.now() / 1000))
  const data = await biliGet<RawRoomOverview>(`${LIVE_API}/xlive/web-room/v1/index/getInfoByRoom?${query}`, cookie, signal)
  if (!data.room_info?.uid || data.room_info.room_id !== roomId) throw new Error('房间概览暂不可用，请重试')
  const result = normalizeOverview(data)
  recordOperation('room-insights', 'overview', 'success', {requestId, roomId, durationMs:Date.now()-startedAt, hasData:true})
  return result
  } catch(error) { recordOperation('room-insights', 'overview', signal?.aborted ? 'cancelled' : 'failure', {requestId, roomId, durationMs:Date.now()-startedAt, errorClass:signal?.aborted ? 'cancelled' : 'request'}); throw error; }
}

export async function getContributionRank(roomId: number, uid: number, cookie: string, signal?: AbortSignal) {
  const requestId=crypto.randomUUID(); const startedAt=Date.now();
  recordOperation('room-insights', 'contribution', 'started', {requestId, roomId});
  try {
  const query = new URLSearchParams({ room_id: String(roomId), ruid: String(uid), page: '1', page_size: '100', type: 'online_rank', switch: 'contribution_rank', platform: 'web' })
  const result = normalizeContribution(await biliGet<RawContribution>(`${LIVE_API}/xlive/general-interface/v1/rank/queryContributionRank?${query}`, cookie, signal), uid)
  recordOperation('room-insights', 'contribution', 'success', {requestId, roomId, durationMs:Date.now()-startedAt, count:result.users.length})
  return result
  } catch(error) { recordOperation('room-insights', 'contribution', signal?.aborted ? 'cancelled' : 'failure', {requestId, roomId, durationMs:Date.now()-startedAt, errorClass:signal?.aborted ? 'cancelled' : 'request'}); throw error; }
}

export async function getGuardPage(roomId: number, uid: number, page: number, cookie: string, signal?: AbortSignal, sort: GuardSort = 'intimacy') {
  const requestId=crypto.randomUUID(); const startedAt=Date.now();
  recordOperation('room-insights', 'guard-page', 'started', {requestId, roomId});
  try {
  const query = new URLSearchParams({ roomid: String(roomId), ruid: String(uid), page: String(page), page_size: '20', typ: guardSortType(sort), platform: 'web' })
  const result = normalizeGuardPage(await biliGet<RawGuardPage>(`${LIVE_API}/xlive/app-room/v2/guardTab/topListNew?${query}`, cookie, signal), uid)
  recordOperation('room-insights', 'guard-page', 'success', {requestId, roomId, durationMs:Date.now()-startedAt, count:result.users.length})
  return result
  } catch(error) { recordOperation('room-insights', 'guard-page', signal?.aborted ? 'cancelled' : 'failure', {requestId, roomId, durationMs:Date.now()-startedAt, errorClass:signal?.aborted ? 'cancelled' : 'request'}); throw error; }
}
