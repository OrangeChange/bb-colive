import test from 'node:test'
import assert from 'node:assert/strict'
import { createDiagnosticLogger, DiagnosticStreamLogger } from '../src/diagnostics/diagnosticLogger.ts'
import { diagnosticCollection } from '../src/diagnostics/collection.ts'

test('普通高频记录按房间和处理结果汇总，异常立即入队，退出补齐不足一分钟的记录', async () => {
  const rows = []
  let now = 1000
  const logger = createDiagnosticLogger({ now: () => now, flushIntervalMs: 0,
    invoke: async (_, {lines}) => rows.push(...lines.trim().split('\n').map(JSON.parse)) })
  try {
    const event = { level:'debug', subsystem:'event', action:'adapt', outcome:'success', roomId:1 }
    for (let i=0;i<12000;i++) logger.record({...event, eventId:String(i), durationMs:i%3})
    logger.record({...event, level:'error', outcome:'failed', eventId:'bad'})
    await logger.flush(false)
    assert.deepEqual(rows.map(x=>x.eventId), ['bad'])
    now += 60000
    await logger.flush(false)
    assert.equal(rows[1].repetitions,12000)
    assert.equal(rows[1].durationMs,1)
    assert.equal(rows[1].maxDurationMs,2)
    assert.equal(rows[1].eventId,undefined)
    for (const roomId of [1,2,1,2]) logger.record({...event, roomId})
    await logger.flush()
    assert.deepEqual(rows.slice(2).map(r=>[r.roomId,r.repetitions]), [[1,2],[2,2]])
    assert.equal(logger.getHealthSnapshot().droppedRecords,0)
  } finally {logger.stop()}
})

test('详细收集期间逐条记录，开始前与停止后的普通汇总不包含正文', async () => {
  const rows = []
  const logger = new DiagnosticStreamLogger({stream:'source',flushIntervalMs:0,
    invoke: async (_, {lines}) => rows.push(...lines.trim().split('\n').map(JSON.parse))})
  const send = () => logger.record({roomId:1,record:{cmd:'DANMU_MSG',data:{text:'测试内容'}}})
  try {
    send(); send()
    const id = diagnosticCollection.start(['scene'], null).id
    send(); send()
    diagnosticCollection.stop('manual')
    send(); send()
    await logger.flush()
    const detail = rows.filter(r=>r.collectionId===id)
    assert.equal(detail.length,2)
    assert.ok(detail.every(r=>r.data.text==='测试内容'))
    const ordinary = rows.filter(r=>!r.collectionId)
    assert.equal(ordinary.reduce((sum,r)=>sum+r.repetitions,0),4)
    assert.doesNotMatch(JSON.stringify(ordinary),/测试内容/)
  } finally {diagnosticCollection.stop('manual'); logger.stop()}
})

test('同类故障首条即时落盘，重复单独计数，详细期间保留每条故障', async () => {
  const rows = []
  const logger = createDiagnosticLogger({ flushIntervalMs: 0,
    invoke: async (_, {lines}) => rows.push(...lines.trim().split('\n').map(JSON.parse)) })
  const failure = {level:'error',subsystem:'event',action:'adaptation',outcome:'failure',data:{cmd:'SEND_GIFT',errorClass:'decode'}}
  try {
    for (let i=0;i<50;i++) logger.record({...failure,eventId:String(i)})
    await logger.flush(false)
    assert.deepEqual(rows.map(r=>r.eventId),['0'])
    diagnosticCollection.start(['scene'],null)
    for (const eventId of ['a','b']) logger.record({...failure,eventId})
    await logger.flush()
    assert.deepEqual(rows.slice(1,3).map(r=>r.eventId),['a','b'])
    assert.equal(rows[3].repetitions,49)
    assert.equal(rows[3].errorClass,'decode')
  } finally { diagnosticCollection.stop('manual');logger.stop() }
})
