import test from 'node:test';
import assert from 'node:assert/strict';
import { selectDiagnosticExport } from '../src/diagnostics/exportSelection.ts';
const now = 2_000_000;
const collection = { id:'c', scopes:['scene'], startedAt:now-60000, endedAt:now-1000, deadline:now+240000, state:'complete', bytes:1 };
test('recent capture is selected without opting into text',()=>{const r=selectDiagnosticExport([],collection,now);assert.equal(r.kind,'collection');assert.equal(r.selection.collectionId,'c');assert.equal(r.selection.includeDetails,false);});
test('a newer mark takes precedence, preserving overlapping capture association',()=>{const r=selectDiagnosticExport([{id:'m',markedAt:now-2000}],collection,now);assert.equal(r.kind,'marker');assert.equal(r.selection.from,now-122000);assert.equal(r.selection.collectionId,'c');});
test('old capture does not keep controlling export',()=>{assert.equal(selectDiagnosticExport([], {...collection,endedAt:1,startedAt:0},now).kind,'recent');});
test('active capture remains selected and exported only through the present',()=>{const r=selectDiagnosticExport([],{...collection,state:'collecting',endedAt:undefined},now);assert.equal(r.selection.to,now);});
