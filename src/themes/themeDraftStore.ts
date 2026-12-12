import { recordOperation } from '../diagnostics/operationDiagnostics.ts';
import { uiText } from "../i18n/index.ts";
import type { ThemeEditorSession } from "./themeEditorSession.ts";

export type ThemeEditorDraft = Omit<ThemeEditorSession, "undo" | "redo" | "externalDocument" | "historyGroup">;
export function captureThemeDraft(session: ThemeEditorSession): ThemeEditorDraft {
  const { undo: _undo, redo: _redo, externalDocument: _external, historyGroup: _group, ...draft } = session;
  return structuredClone(draft);
}

export function createThemeDraftStore(factory: IDBFactory = indexedDB) {
  let database: Promise<IDBDatabase> | undefined;
  let pending: Promise<unknown> = Promise.resolve();
  const connect = () => database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("danmu-theme-editor-drafts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "themeId" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error); };
  });
  const run = <T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const result = pending.then(async () => {
      const db = await connect();
      return new Promise<T>((resolve, reject) => {
        const transaction = db.transaction("drafts", mode);
        const request = operation(transaction.objectStore("drafts"));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error ?? request.error);
        transaction.onabort = () => reject(transaction.error ?? new Error(uiText("themeDraftStore.createThemeDraftStore.run.result")));
      });
    });
    pending = result.then(() => { recordOperation('event-personalization', 'editor-draft', 'success', { mode }); }, () => { recordOperation('event-personalization', 'editor-draft', 'failure', { mode, errorClass: 'draft-storage' }); });
    return result;
  };
  const remove = (themeId: string) => run("readwrite", store => store.delete(themeId));
  const write = (draft: ThemeEditorDraft) => run("readwrite", store => store.put(draft));

  // 编辑会话会原地更新。每个时间窗只在提交时复制一次，持续输入也会定期落盘。
  let scheduled: { session: ThemeEditorSession; timer: ReturnType<typeof setTimeout>; commit(): void; done: Promise<void> } | undefined;
  let lastWrite = Promise.resolve();
  function flush() {
    scheduled?.commit();
    return lastWrite;
  }
  function schedule(session: ThemeEditorSession) {
    if (scheduled?.session === session) return scheduled.done;
    scheduled?.commit();
    let commit!: () => void;
    const done = new Promise<void>((resolve, reject) => {
      commit = () => {
        clearTimeout(scheduled!.timer);
        scheduled = undefined;
        lastWrite = done;
        try {
          const result = session.dirty ? write(captureThemeDraft(session)) : remove(session.themeId);
          result.then(() => resolve(), reject);
        } catch (error) { reject(error); }
      };
    });
    scheduled = { session, timer: setTimeout(commit, 150), commit, done };
    return done;
  }
  return {
    schedule, flush,
    list() {
      scheduled?.commit();
      return run<ThemeEditorDraft[]>("readonly", store => store.getAll());
    },
    remove(themeId: string) {
      scheduled?.commit();
      return lastWrite = remove(themeId);
    },
  };
}

let store: ReturnType<typeof createThemeDraftStore> | undefined;
export const drafts = () => store ??= createThemeDraftStore();
export const flushThemeDrafts = () => store?.flush();
