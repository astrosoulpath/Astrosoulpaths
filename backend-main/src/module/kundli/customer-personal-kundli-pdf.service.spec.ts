import { CustomerPersonalKundliPdfService } from './customer-personal-kundli-pdf.service';
import type {
  GenerateSavedKundliPdfInput,
  KundliPdfService,
} from './kundli-pdf.service';
const base: GenerateSavedKundliPdfInput & { profileId: string } = {
  profileId: 'synthetic',
  kundliId: 'synthetic',
  name: 'Unit fixture',
  gender: 'OTHER',
  birthPlace: 'Unit fixture',
  dob: '2000-01-01',
  tob: '00:00',
  latitude: 0,
  longitude: 0,
  timezone: 0,
  lang: 'en',
  report: {},
};
describe('Customer PDF interpretation composition', () => {
  const make = () => {
    const original = {
      generateProfileKundliPdf: jest.fn(async () =>
        Buffer.from('%PDF-ORIGINAL'),
      ),
    };
    return {
      original,
      service: new CustomerPersonalKundliPdfService(
        original as unknown as KundliPdfService,
      ),
    };
  };
  it('preserves original report generation when there is no stored interpretation', async () => {
    const h = make(),
      input = {
        ...base,
        profileId: 'synthetic',
        lang: 'en',
        report: { analysis: {} },
      } as GenerateSavedKundliPdfInput & { profileId: string };
    const before = JSON.stringify(input);
    expect((await h.service.generateProfileKundliPdf(input)).toString()).toBe(
      '%PDF-ORIGINAL',
    );
    expect(JSON.stringify(input)).toBe(before);
    expect(h.original.generateProfileKundliPdf).toHaveBeenCalledWith(input);
  });
  it('rejects unsupported PDF languages without fallback', async () => {
    const h = make();
    await expect(
      h.service.generateProfileKundliPdf({
        ...base,
        lang: 'unsupported',
        report: {},
      } as GenerateSavedKundliPdfInput & { profileId: string }),
    ).rejects.toThrow();
    expect(h.original.generateProfileKundliPdf).not.toHaveBeenCalled();
  });
  it('does not use interpretations to disguise incomplete calculation data', async () => {
    const h = make();
    await expect(
      h.service.generateProfileKundliPdf({
        ...base,
        lang: 'en',
        report: { analysis: { health: 'UNIT TEST ONLY' } },
      } as GenerateSavedKundliPdfInput & { profileId: string }),
    ).rejects.toThrow('incomplete');
    expect(h.original.generateProfileKundliPdf).not.toHaveBeenCalled();
  });
});
