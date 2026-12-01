type JsonRecord = Record<string, unknown>;
type StoredReport = { lang: string; vedic: unknown } | null;
const record = (value: unknown): JsonRecord =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};

/** Prisma's JSON transport may round a double by a few machine epsilons.
 * Compare only for storage identity; never round or change engine output. */
export function sameStoredChartValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number')
    return (
      Number.isFinite(a) &&
      Number.isFinite(b) &&
      Math.abs(a - b) <=
        4 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b))
    );
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((v, i) => sameStoredChartValue(v, b[i]))
    );
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as JsonRecord,
    right = b as JsonRecord;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(
      (k) => Object.hasOwn(right, k) && sameStoredChartValue(left[k], right[k]),
    )
  );
}

/** Read-only view enrichment. The canonical claim proves ownership; a shared
 * birth hash alone never does. No original claim, calculation or text changes. */
export async function withStoredKundliAnalysis<T>(
  response: T,
  read: (kundliId: string, language: string) => Promise<StoredReport>,
): Promise<T> {
  const body = record(response),
    kundli = record(body.kundli),
    report = record(body.report);
  if (
    typeof kundli.id !== 'string' ||
    typeof report.language !== 'string' ||
    report.provider !== 'local-vedic' ||
    !report.birthChart ||
    !report.navamsaChart ||
    !Array.isArray(report.planetaryPositions)
  )
    return response;
  let stored: StoredReport;
  try {
    stored = await read(kundli.id, report.language);
  } catch {
    return response;
  }
  if (!stored || stored.lang !== report.language) return response;
  const cached = record(stored.vedic);
  const keys = [
    'provider',
    'language',
    'input',
    'birthChart',
    'navamsaChart',
    'planetaryPositions',
    'ascendant',
    'dasha',
    'panchang',
    'yogas',
    'dosha',
    'extended',
    'kp',
    'houses',
    'shadbala',
    'ashtakavarga',
  ];
  if (
    keys.some(
      (key) => !sameStoredChartValue(report[key] ?? null, cached[key] ?? null),
    )
  )
    return response;
  const original = record(report.analysis),
    available = record(cached.analysis),
    analysis = { ...original };
  let changed = false;
  for (const key of [
    'character',
    'career',
    'finance',
    'health',
    'marriage',
    'd1Explanation',
    'd9Explanation',
    'remedies',
    'transit',
    'houses',
    'dashaDisplay',
  ]) {
    const missing =
      original[key] == null ||
      (Array.isArray(original[key]) && original[key].length === 0) ||
      (typeof original[key] === 'string' && !original[key].trim());
    if (missing && available[key] != null) {
      analysis[key] = available[key];
      changed = true;
    }
  }
  return changed
    ? ({ ...body, report: { ...report, analysis } } as T)
    : response;
}
