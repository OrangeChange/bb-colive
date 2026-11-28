import {createArchivePaidAccumulator} from './archivePaidAccumulator.ts';

export type ArchivePaidWorkerRequest = {kind: 'append'; payloads: string[]} | {kind: 'finish'};
export function createArchivePaidCalculator() {
  if (typeof Worker === 'undefined') {
    const accumulator = createArchivePaidAccumulator();
    return {async append(payloads: string[]) { accumulator.append(payloads); }, async finish() { return accumulator.finish(); }, close() {}};
  }
  const worker = new Worker(new URL('./archivePaidTotalsWorker.ts', import.meta.url), {type: 'module'});
  let pending: {resolve(total: number): void; reject(error: Error): void} | undefined;
  worker.onmessage = (event: MessageEvent<{total?: number; error?: string}>) => {
    const request = pending;
    pending = undefined;
    if (event.data.error) request?.reject(new Error(event.data.error));
    else request?.resolve(event.data.total ?? 0);
  };
  worker.onerror = event => { pending?.reject(new Error(event.message)); pending = undefined; };
  const send = (message: ArchivePaidWorkerRequest) => new Promise<number>((resolve, reject) => {
    pending = {resolve, reject};
    worker.postMessage(message);
  });
  return {
    async append(payloads: string[]) { await send({kind: 'append', payloads}); },
    finish() { return send({kind: 'finish'}); },
    close() { worker.terminate(); },
  };
}
