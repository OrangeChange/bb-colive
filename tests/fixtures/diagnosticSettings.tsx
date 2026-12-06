import '../../src/shadcn.css';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DiagnosticSettings } from '../../src/components/DiagnosticSettings';
import type { IssueMarker } from '../../src/diagnostics/diagnosticTypes';
const test = window as any;
test.exports = []; test.directoryOpened = 0;
function Fixture() {
  const [markers,setMarkers] = useState<IssueMarker[]>([]);
  return <div className="settings-panel-frame" style={{width:400,padding:8,margin:16}}><DiagnosticSettings
    status={{status:'healthy',totalBytes:13.2*1024*1024,normalBytes:0,detailedBytes:0,writeFailures:0,discarded:0,truncated:0,pending:0,droppedRecords:0}}
    markers={markers} onMarkIssue={(note,markedAt)=>setMarkers([{id:'issue-test',sessionId:'test',markedAt:markedAt??Date.now(),note}])}
    onExport={async(mode,path,selection)=>{test.exports.push({mode,path,selection});if(test.holdExport)await new Promise<void>(resolve=>test.finishExport=resolve);return {outputPath:path};}}
    onExportStateChange={()=>{}} onOpenDirectory={()=>{test.directoryOpened++}} />
  </div>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
