import type {ArchiveDatabase} from './archiveTypes.ts';
import {createArchivePaidCalculator} from './archivePaidCalculator.ts';

export interface ArchivePaidTotalCalculation {sessionId: string; expectedPaidTotal: number; total: number}
const PAGE_SIZE = 500;
const fields = (root: string, names: string[]) => `json_object(${names.map(name => `'${name}',json(e.payload_json -> '$.${root}.${name}')`).join(',')})`;
const nested = (root: string, names: string[]) => `CASE WHEN json_type(e.payload_json,'$.${root}')='object' THEN ${fields(root, names)} ELSE json(e.payload_json -> '$.${root}') END`;
const projection = `json_object(
  'id',json(e.payload_json -> '$.id'),
  'msgType',json(e.payload_json -> '$.msgType'),
  'comboId',json(e.payload_json -> '$.comboId'),
  'isComboUpdate',json(e.payload_json -> '$.isComboUpdate'),
  'gift',${nested('gift', ['isFree','count','blindGiftName','blindPriceRmb','totalRmb','priceRmb'])},
  'sc',${nested('sc', ['price'])},'guard',${nested('guard', ['priceRmb'])})`;

export async function calculateArchivePaidTotals(database: ArchiveDatabase, sessionIds?: readonly string[]): Promise<ArchivePaidTotalCalculation[]> {
  const ids = sessionIds === undefined ? undefined : [...new Set(sessionIds)];
  if (ids?.length === 0) return [];
  const sessions = await database.select<Array<{sessionId: string; paidTotal: number; maxOrdinal: number | null}>>(
    `SELECT s.session_id AS sessionId,s.paid_total AS paidTotal,
      (SELECT MAX(e.ordinal) FROM archive_event e WHERE e.session_id=s.session_id) AS maxOrdinal
     FROM archive_session s ${ids ? `WHERE s.session_id IN (${ids.map((_,i)=>'$'+(i+1)).join(',')})` : ''}
     ORDER BY s.session_id`, ids ?? []);
  if (!sessions.length) return [];
  const calculator = createArchivePaidCalculator();
  const totals: ArchivePaidTotalCalculation[] = [];
  try {
    for (const session of sessions) {
      let cursor: number | undefined;
      if (session.maxOrdinal !== null) for (;;) {
        const values: unknown[] = [session.sessionId, session.maxOrdinal];
        const after = cursor === undefined ? '' : `AND e.ordinal > $${values.push(cursor)}`;
        const rows = await database.select<Array<{ordinal: number; payloadJson: string}>>(
          `SELECT e.ordinal AS ordinal,${projection} AS payloadJson FROM archive_event e
           WHERE e.session_id=$1 AND e.ordinal <= $2 ${after}
             AND CASE WHEN json_valid(e.payload_json) THEN json_extract(e.payload_json,'$.msgType') IN (1,2,3,9) ELSE 0 END
           ORDER BY e.ordinal,e.event_key LIMIT ${PAGE_SIZE}`, values);
        if (rows.length) {
          await calculator.append(rows.map(row => row.payloadJson));
          cursor = rows[rows.length - 1].ordinal;
        }
        if (rows.length < PAGE_SIZE) break;
      }
      totals.push({sessionId: session.sessionId, expectedPaidTotal: session.paidTotal, total: await calculator.finish()});
    }
    return totals;
  } finally { calculator.close(); }
}
