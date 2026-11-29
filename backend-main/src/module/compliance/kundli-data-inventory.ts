import type { DataRule } from './deletion-store';

// Data coverage only, not a legal retention/deadline approval. Fulfilment stays gated.
export const KUNDLI_DATA_RULES: readonly DataRule[] = [
  {
    table: 'CustomerFreeKundli',
    ownerColumn: 'userId',
    action: 'DELETE',
    category: 'birthProfile',
  },
  {
    table: 'CustomerFreeKundliEligibility',
    ownerColumn: 'userId',
    action: 'DELETE',
    category: 'birthProfile',
  },
  {
    table: 'CustomerFreeKundliCutover',
    ownerColumn: 'id',
    action: 'RETAIN',
    category: 'config',
  },
];
export function requireKundliDataCoverage(
  rules: readonly DataRule[],
  approvedTables: readonly string[],
): void {
  for (const required of KUNDLI_DATA_RULES) {
    const actual = rules.find((rule) => rule.table === required.table);
    if (
      !approvedTables.includes(required.table) ||
      !actual ||
      actual.ownerColumn !== required.ownerColumn ||
      actual.action !== required.action ||
      actual.category !== required.category
    ) {
      throw new Error('KUNDLI_DATA_INVENTORY_REVIEW_REQUIRED');
    }
  }
}
