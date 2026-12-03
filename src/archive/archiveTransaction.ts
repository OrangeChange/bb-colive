import { invoke } from "@tauri-apps/api/core";
import type {
  ArchiveDatabaseResult,
  ArchiveTransactionStatement,
} from "./archiveTypes.ts";

function normalizeValue(value: unknown): unknown {
  return value === undefined ? null : value;
}

export const executeArchiveTransaction = async (
  statements: readonly ArchiveTransactionStatement[],
  debug = false,
): Promise<ArchiveDatabaseResult[]> => invoke<ArchiveDatabaseResult[]>(
  "execute_archive_transaction",
  {
    debug,
    statements: statements.map((statement) => ({
      sql: statement.sql,
      values: statement.values.map(normalizeValue),
    })),
  },
);
