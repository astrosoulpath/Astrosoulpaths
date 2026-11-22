jest.mock('../../infrastructure/supabase/supabase.module', () => ({
  SupabaseModule: class SupabaseModule {},
}));
jest.mock('./guards/consultation-kundli-auth.guard', () => ({
  ConsultationKundliAuthGuard: class ConsultationKundliAuthGuard {},
}));
import { LocalVedicKundliProvider } from './providers/local-vedic-kundli.provider';
import { ConsultationKundliV1Module } from './consultation-kundli-v1.module';
import { ConsultationKundliV1Controller } from './consultation-kundli-v1.controller';
import { validateProfessionalKundliReport } from './professional-kundli-report.validator';
import { KundliPdfService } from './kundli-pdf.service';

describe('shared mobile/backend local engine integration (real calculations)', () => {
  afterEach(() => jest.useRealTimers());
  it.each([
    {},
    { KUNDLI_CONSENT_V1_ENABLED: 'true' },
    {
      KUNDLI_CONSENT_V1_ENABLED: 'true',
      KUNDLI_CONSENT_POLICY_APPROVED: 'wrong',
    },
  ])('does not register routes without both existing approvals %j', (env) => {
    expect(
      ConsultationKundliV1Module.registerIfApproved(env).controllers,
    ).toBeUndefined();
  });
  it('registers the maintained route only for the exact consent policy', () => {
    const module = ConsultationKundliV1Module.registerIfApproved({
      KUNDLI_CONSENT_V1_ENABLED: 'true',
      KUNDLI_CONSENT_POLICY_APPROVED: 'kundli-local-v1',
    });
    expect(module.controllers).toEqual([ConsultationKundliV1Controller]);
    expect(module.providers).toContain(LocalVedicKundliProvider);
  });
  const fixtures = [
    {
      dob: '1995-08-15',
      tob: '10:30',
      lat: 25.5941,
      lon: 85.1376,
      timezone: 5.5,
    },
    {
      dob: '2000-01-01',
      tob: '12:00',
      lat: 51.5074,
      lon: -0.1278,
      timezone: 0,
    },
    {
      dob: '1988-06-15',
      tob: '08:15',
      lat: 40.7128,
      lon: -74.006,
      timezone: -4,
    },
  ];
  it.each(fixtures)(
    'uses identical calculations for identical mobile/consultation inputs %j',
    async (params) => {
      jest.useFakeTimers({
        doNotFake: [
          'nextTick',
          'setImmediate',
          'setTimeout',
          'clearTimeout',
          'performance',
        ],
      });
      jest.setSystemTime(new Date('2026-11-09T00:00:00Z'));
      // Flutter calls Nest; it does not have a second Dart astronomy implementation.
      const mobileBackend = await new LocalVedicKundliProvider().generate(
        params,
        'en',
      );
      const websiteBackend = await new LocalVedicKundliProvider().generate(
        params,
        'en',
      );
      expect(websiteBackend).toEqual(mobileBackend); // exact parity: tolerance zero
      expect(validateProfessionalKundliReport(websiteBackend).valid).toBe(true);
      expect(websiteBackend.metadata).toMatchObject({
        engine: 'astronomy-engine',
        ayanamsha: 'lahiri',
        houseSystem: 'whole-sign',
        generatedCharts: ['D1', 'D9'],
      });
      expect(websiteBackend.planetaryPositions?.length).toBeGreaterThanOrEqual(
        9,
      );
    },
    30000,
  );
  it('renders an actual engine report with the existing PDF renderer', async () => {
    const report = await new LocalVedicKundliProvider().generate(
      fixtures[0],
      'en',
    );
    const pdf = await new KundliPdfService().generateSavedKundliPdf({
      kundliId: 'synthetic-chart',
      savedRecordId: 'synthetic-record',
      name: 'Synthetic consented chart',
      gender: 'OTHER',
      birthPlace: 'Synthetic Patna',
      dob: fixtures[0].dob,
      tob: fixtures[0].tob,
      latitude: fixtures[0].lat,
      longitude: fixtures[0].lon,
      timezone: 5.5,
      lang: 'en',
      report,
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  }, 30000);
});
