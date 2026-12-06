import assert from 'node:assert/strict';
import { test } from 'node:test';

test('接收与显示记录在默认写入前移除用户内容', async () => {
  const {createDiagnosticContext} = await import('../src/diagnostics/diagnosticLogger.ts');
  const {createSourceDiagnosticLogger} = await import('../src/diagnostics/sourceLogger.ts');
  const {createRenderDiagnosticLogger} = await import('../src/diagnostics/renderLogger.ts');
  const lines = [];
  const context = createDiagnosticContext({invoke: async () => {}, flushIntervalMs: 0});
  const deps = {context, flushIntervalMs: 0, invoke: async (_, args) => lines.push(args.lines)};
  const source = createSourceDiagnosticLogger(deps);
  const render = createRenderDiagnosticLogger(deps);
  try {
    source.record({cmd:'DANMU_MSG', data:{text:'私密内容',cookie:'fake-secret'},roomId:1});
    render.record({action:'new',text:'私密内容',imgs:['https://example.com/private?token=fake-secret'],eventId:'e1'});
    await source.flush(); await render.flush();
    assert.ok(lines.length > 0);
    assert.ok(!lines.join('').includes('私密内容'));
    assert.ok(!lines.join('').includes('fake-secret'));
    assert.ok(lines.join('').includes('DANMU_MSG'));
    assert.ok(lines.join('').includes('e1'));
  } finally { source.stop(); render.stop(); context.stop(); }
});
