import {
  KUNDLI_DATA_RULES,
  requireKundliDataCoverage,
} from './kundli-data-inventory';
describe('Kundli personal-data inventory coverage', () => {
  const tables = KUNDLI_DATA_RULES.map((rule) => rule.table);
  it('requires explicit owner-scoped snapshot and eligibility erasure with configuration retention', () => {
    expect(() =>
      requireKundliDataCoverage(KUNDLI_DATA_RULES, tables),
    ).not.toThrow();
    expect(
      KUNDLI_DATA_RULES.filter((rule) => rule.action === 'DELETE').every(
        (rule) => rule.ownerColumn === 'userId',
      ),
    ).toBe(true);
  });
  it('rejects an old inventory rather than silently retaining birth snapshots', () => {
    expect(() => requireKundliDataCoverage([], [])).toThrow(
      'KUNDLI_DATA_INVENTORY_REVIEW_REQUIRED',
    );
  });
  it('rejects retaining personal Kundli snapshots as global configuration', () => {
    const wrong = KUNDLI_DATA_RULES.map((rule) => ({
      ...rule,
      action: 'RETAIN' as const,
    }));
    expect(() => requireKundliDataCoverage(wrong, tables)).toThrow(
      'KUNDLI_DATA_INVENTORY_REVIEW_REQUIRED',
    );
  });
  it('rejects a wrong owner column', () => {
    expect(() =>
      requireKundliDataCoverage(
        KUNDLI_DATA_RULES.map((rule) => ({ ...rule, ownerColumn: 'id' })),
        tables,
      ),
    ).toThrow();
  });
});
