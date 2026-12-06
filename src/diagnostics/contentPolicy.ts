const BASE_FIELDS = new Set(recordFields.base);
import recordFields from './recordFields.json' with { type: 'json' };
const CONTENT_FIELDS = new Set(recordFields.content);
const CONTAINER_FIELDS = new Set(recordFields.containers);
const BLOCKED = /^(?:cookie|cookies|token|accessToken|refreshToken|authorization|headers|apiKey|api_key|secret|password|credential|credentials|identityCode|streamKey|uid|uname|username|nickname|face|avatar|url|uri|path|endpoint|args|audio|video|css|raw)$/i;
const PRIVATE_VALUE = /(?:https?:\/\/|file:\/\/|[A-Z]:[\\/]|\\\\)|\b(?:Bearer\s+\S+|(?:api[_-]?key|token|password|secret|authorization|cookie)\s*[:=]\s*\S+)/i;
const encoder = new TextEncoder();
export const DIAGNOSTIC_FIELD_BYTES = 8192;
export const DIAGNOSTIC_RECORD_BYTES = 65536;

/** Select diagnostic fields before writing or submitting to another window. */
export function sanitizeDiagnosticRecord(input: Record<string, unknown>, detailed: boolean): Record<string, unknown> {
  const truncated: Array<{ field: string; originalBytes: number }> = [];
  const visit = (value: unknown, path: string, key: string): unknown => {
    if (BLOCKED.test(key) || (key === 'sessionId' && path !== key)) return undefined;
    if (!BASE_FIELDS.has(key) && !CONTAINER_FIELDS.has(key) && !(detailed && CONTENT_FIELDS.has(key)) && !(input.kind === 'marker' && key === 'note' && path === key)) return undefined;
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value === 'string') {
      if (PRIVATE_VALUE.test(value)) return undefined;
      const bytes = encoder.encode(value);
      if (bytes.length <= DIAGNOSTIC_FIELD_BYTES) return value;
      truncated.push({ field: path, originalBytes: bytes.length });
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, DIAGNOSTIC_FIELD_BYTES - 3)).replace(/\uFFFD$/, '');
    }
    if (Array.isArray(value)) {
      if (value.length > 100) truncated.push({ field: path, originalBytes: encoder.encode(JSON.stringify(value)).length });
      return value.slice(0, 100).map((item, index) => typeof item === 'object' && item !== null ? object(item as Record<string, unknown>, `${path}.${index}`) : visit(item, `${path}.${index}`, key)).filter(item => item !== undefined);
    }
    if (typeof value === 'object') return object(value as Record<string, unknown>, path);
    return undefined;
  };
  const object = (value: Record<string, unknown>, prefix: string): Record<string, unknown> => {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const safe = visit(item, prefix ? `${prefix}.${key}` : key, key);
      if (safe !== undefined) result[key] = safe;
    }
    return result;
  };
  const result = object(input, '');
  if (truncated.length) result.truncatedFields = truncated;
  if (encoder.encode(JSON.stringify(result)).length > DIAGNOSTIC_RECORD_BYTES) {
    const summary: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(result)) {
      if (BASE_FIELDS.has(key) && (value === null || typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'string' && encoder.encode(value).length <= 256))) summary[key] = value;
    }
    summary.truncated = true;
    summary.originalBytes = encoder.encode(JSON.stringify(result)).length;
    return summary;
  }
  return result;
}
