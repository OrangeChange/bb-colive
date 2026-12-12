import { setUiLanguage, uiText } from "../i18n/index.ts";
import { projectArchiveEvents } from "./archiveProjection.ts";
import { buildArchiveDataBundle, projectArchiveDataEvent } from "./archiveDataExport.ts";
import { archiveCsvFileName, serializeArchiveDataAiJson, serializeArchiveDataCsv, serializeArchiveDataExcel, zipArchiveDataCsv } from "./archiveDataExportFormats.ts";
import type { ArchiveDataExportItem, ArchiveDataExportRequest, ArchiveDataExportResult } from "./archiveDataExportTypes.ts";
import type { ArchiveEventRecord, ArchiveSessionSummary } from "./archiveTypes.ts";

const records: ArchiveEventRecord[] = [];
const sessions: ArchiveSessionSummary[] = [];
const items: ArchiveDataExportItem[] = [];

function finish({ scope, format, direction, categories, language }: Extract<ArchiveDataExportRequest, { kind: "finish" }>): ArchiveDataExportResult {
  setUiLanguage(language);
  if (!items.length) throw new Error(uiText("reviewDataExportDialog.ReviewDataExportDialog.exportData5"));
  const bundle = { scope, ...buildArchiveDataBundle(sessions, items, format === "ai-json" ? "asc" : direction) };
  let bytes: Uint8Array;
  let extension: string;
  if (format === "excel") {
    bytes = serializeArchiveDataExcel(bundle);
    extension = "xlsx";
  } else if (format === "ai-json") {
    bytes = serializeArchiveDataAiJson(bundle);
    extension = "json";
  } else if (categories.length === 1) {
    bytes = serializeArchiveDataCsv(categories[0], bundle.rowsByCategory[categories[0]]);
    extension = "csv";
  } else {
    const files: Record<string, Uint8Array> = {};
    for (const id of categories) files[archiveCsvFileName(id)] = serializeArchiveDataCsv(id, bundle.rowsByCategory[id]);
    bytes = zipArchiveDataCsv(files);
    extension = "zip";
  }
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return { count: items.length, contentsBase64: btoa(binary), extension };
}

self.onmessage = ({ data }: MessageEvent<ArchiveDataExportRequest>) => {
  try {
    if (data.kind === "finish") return self.postMessage(finish(data));
    records.push(...data.records);
    // 礼物连击可能跨页，按场合并后只保留导出列。
    if (data.session) {
      sessions.push(data.session);
      for (const row of projectArchiveEvents(records, { filters: data.filters, direction: "asc" })) {
        const item = projectArchiveDataEvent(row);
        if (item) items.push(item);
      }
      records.length = 0;
    }
    self.postMessage(null);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
