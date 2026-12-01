import { sameStoredChartValue } from './kundli-stored-analysis';
import { withStoredKundliAnalysis } from './kundli-stored-analysis';

describe('owned stored interpretation reuse', () => {
  const report = {
    provider: 'local-vedic',
    language: 'en',
    birthChart: { Sun: { house: 1 } },
    navamsaChart: { Sun: { house: 2 } },
    planetaryPositions: [{ name: 'Sun', longitude: 10 }],
    dasha: { timeline: [] },
    input: { dob: '1990-01-01' },
  };
  it('fills only missing stored interpretation fields without mutating the canonical claim', async () => {
    const response = { kundli: { id: 'owned-chart' }, report },
      before = JSON.stringify(response),
      read = jest.fn().mockResolvedValue({
        lang: 'en',
        vedic: {
          ...report,
          analysis: { career: 'Synthetic stored text for unit comparison' },
        },
      });
    const result = await withStoredKundliAnalysis(response, read);
    expect(
      (result.report as typeof report & { analysis: { career: string } })
        .analysis.career,
    ).toBe('Synthetic stored text for unit comparison');
    expect(JSON.stringify(response)).toBe(before);
    expect(read).toHaveBeenCalledWith('owned-chart', 'en');
  });
  it('never replaces an existing interpretation or changes chart facts', async () => {
    const response = {
      kundli: { id: 'owned-chart' },
      report: {
        ...report,
        analysis: { career: 'Original stored interpretation' },
      },
    };
    expect(
      await withStoredKundliAnalysis(response, () =>
        Promise.resolve({
          lang: 'en',
          vedic: {
            ...report,
            analysis: { career: 'New stored interpretation' },
          },
        }),
      ),
    ).toBe(response);
  });
  it('rejects mismatched calculation facts and mismatched language', async () => {
    const response = { kundli: { id: 'owned-chart' }, report };
    expect(
      await withStoredKundliAnalysis(response, () =>
        Promise.resolve({
          lang: 'en',
          vedic: {
            ...report,
            planetaryPositions: [{ name: 'Sun', longitude: 11 }],
            analysis: { career: 'Other chart' },
          },
        }),
      ),
    ).toBe(response);
    expect(
      await withStoredKundliAnalysis(response, () =>
        Promise.resolve({
          lang: 'hi',
          vedic: { ...report, analysis: { career: 'Other language' } },
        }),
      ),
    ).toBe(response);
  });
  it('does not read unowned chart hashes or request missing interpretations', async () => {
    const read = jest.fn();
    const response = { report };
    expect(await withStoredKundliAnalysis(response, read)).toBe(response);
    expect(read).not.toHaveBeenCalled();
    const owned = { kundli: { id: 'owned-chart' }, report };
    expect(
      await withStoredKundliAnalysis(owned, () => Promise.resolve(null)),
    ).toBe(owned);
    expect(
      await withStoredKundliAnalysis(owned, () =>
        Promise.reject(Error('Cache unavailable')),
      ),
    ).toBe(owned);
  });
});

describe('JSON double transport compatibility', () => {
  it('accepts machine rounding without changing supplied values', () => {
    const a = { longitude: 100 },
      b = { longitude: 100 + Number.EPSILON * 100 };
    const original = JSON.stringify(a);
    expect(sameStoredChartValue(a, b)).toBe(true);
    expect(JSON.stringify(a)).toBe(original);
  });
  it('rejects meaningful chart changes and different identities', () => {
    expect(
      sameStoredChartValue({ longitude: 100 }, { longitude: 100.000001 }),
    ).toBe(false);
    expect(sameStoredChartValue({ owner: 'a' }, { owner: 'b' })).toBe(false);
  });
});
