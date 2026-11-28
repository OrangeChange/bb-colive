import {createArchivePaidAccumulator} from './archivePaidAccumulator.ts';
import type {ArchivePaidWorkerRequest} from './archivePaidCalculator.ts';

const accumulator = createArchivePaidAccumulator();
self.onmessage = (event: MessageEvent<ArchivePaidWorkerRequest>) => {
  try {
    if (event.data.kind === 'append') {
      accumulator.append(event.data.payloads);
      self.postMessage({});
    } else self.postMessage({total: accumulator.finish()});
  } catch (error) {
    self.postMessage({error: error instanceof Error ? error.message : String(error)});
  }
};
