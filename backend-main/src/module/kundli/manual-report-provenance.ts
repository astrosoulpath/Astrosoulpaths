import { createHash } from 'node:crypto';

type ReportRecord = Record<string, unknown>;
const textFields = [
  'id',
  'callSessionId',
  'customerUserId',
  'astrologerId',
  'status',
  'title',
  'summary',
  'character',
  'career',
  'marriage',
  'finance',
  'health',
  'remedies',
  'notes',
];

/** A specific reviewed record fingerprint, never a broad keyword filter. */
export function manualReportFingerprint(report: ReportRecord): string {
  const canonical = Object.fromEntries(
    textFields.map((key) => [key, report[key] ?? null]),
  );
  for (const key of ['createdAt', 'updatedAt', 'finalizedAt']) {
    const value = report[key];
    canonical[key] =
      value == null
        ? null
        : new Date(value as string | number | Date).toISOString();
  }
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function isConfirmedTestManualReport(
  report: ReportRecord,
  configured = process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256 || '',
): boolean {
  if (!configured.trim()) return false;
  const fingerprints = configured
    .split(',')
    .map((value) => value.trim().toLowerCase());
  if (fingerprints.some((value) => !/^[a-f0-9]{64}$/.test(value))) {
    throw new Error('Invalid confirmed-test report exclusion configuration');
  }
  return fingerprints.includes(manualReportFingerprint(report));
}
