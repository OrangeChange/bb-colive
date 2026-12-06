import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticCollection, collectionScopeFor, associateDiagnosticEvent, relatedDiagnosticScope } from '../src/diagnostics/collection.ts';
test('单选翻译不收无关现场正文，关联事件仅在本次收集中有效', () => {
  diagnosticCollection.start(['translation'], '1');
  assert.equal(collectionScopeFor('scene'), undefined);
  assert.equal(relatedDiagnosticScope('unrelated'), undefined);
  associateDiagnosticEvent('translated', 'translation');
  assert.equal(relatedDiagnosticScope('translated'), 'translation');
  diagnosticCollection.stop('manual');
  assert.equal(relatedDiagnosticScope('translated'), undefined);
  diagnosticCollection.start(['translation'], '1');
  assert.equal(relatedDiagnosticScope('translated'), undefined);
  diagnosticCollection.stop('manual');
});
