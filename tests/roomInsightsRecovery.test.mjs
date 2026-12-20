import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { QueryClient } from '@tanstack/react-query'

const bundle = await build({
  entryPoints: ['src/protocol/roomInsightsApi.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'insights-io', setup(builder) {
    builder.onResolve({ filter: /liveDanmakuTransport|operationDiagnostics/ }, args => ({ path: args.path, namespace: 'io' }))
    builder.onLoad({ filter: /.*/, namespace: 'io' }, () => ({
      contents: 'export const recordOperation = (...args) => globalThis.rankEvents.push(args); export const liveHttp = (...args) => globalThis.rankHttp(...args)'
    }))
  }}]
})
const api = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const client = new QueryClient({ defaultOptions: { queries: { retry: api.retryInsight, retryDelay: 0 } } })
const rank = () => api.getContributionRank(123, 456, 'private-cookie')
const key = ['rank']
const refresh = () => client.fetchQuery({ queryKey: key, queryFn: rank })
const response = data => Response.json({code: 0, data})
globalThis.rankEvents = []

test('短暂超时后恢复，持续失败保留旧榜，成功后清除错误', async () => {
  let count = 0
  globalThis.rankHttp = async () => {
    if (++count === 1) throw 'request timed out'
    return response({item: [], count: 8})
  }
  const previous = await refresh()
  assert.equal(count, 2)
  assert.equal(rankEvents[1][3].errorClass, 'timeout')
  count = 0
  globalThis.rankHttp = async () => { count++; throw 'dns' }
  await assert.rejects(refresh(), { errorClass: 'dns' })
  assert.equal(count, 3)
  assert.equal(client.getQueryData(key), previous)
  globalThis.rankHttp = async () => response({item: [], count: 9})
  await refresh()
  assert.equal(client.getQueryState(key).error, null)
})

test('平台限制、无效响应和取消不连续重试，不记录原始响应', async () => {
  for (const [result, expected] of [
    [new Response('private-body', {status: 412}), {errorClass:'http',httpStatus:412}],
    [Response.json({code:-101,message:'private-body'}), {errorClass:'platform',remoteCode:-101}],
    [new Response('private-body'), {errorClass:'response'}],
  ]) {
    let count = 0
    globalThis.rankHttp = async () => { count++; return result }
    await assert.rejects(refresh(), expected)
    assert.equal(count, 1)
    for (const [field, value] of Object.entries(expected)) assert.equal(rankEvents.at(-1)[3][field], value)
  }
  const abort = new AbortController()
  globalThis.rankHttp = async () => { abort.abort(); throw 'cancelled' }
  await assert.rejects(api.getGuardPage(123,456,2,'private-cookie',abort.signal), {errorClass:'cancelled'})
  assert.equal(rankEvents.at(-1)[2], 'cancelled')
  assert.equal(rankEvents.at(-1)[3].page, 2)
  assert.doesNotMatch(JSON.stringify(rankEvents), /private-/)
})

test('底栏 TLS 握手中断后自动恢复，连续失败最多重试两次', async () => {
  let attempts = 0
  globalThis.rankHttp = async () => {
    if (++attempts < 3) throw 'tls'
    return response({item: [], count: 1})
  }
  await refresh()
  assert.equal(attempts, 3)
  assert.equal(api.retryInsight(2, new api.InsightError('tls')), false)
})
