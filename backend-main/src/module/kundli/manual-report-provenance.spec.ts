import { AstrologerKundliReportStatus } from '@prisma/client';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  manualReportFingerprint,
  isConfirmedTestManualReport,
} from './manual-report-provenance';
import { AstrologerKundliReportService } from './astrologer-kundli-report.service';
import { AstrologerKundliReportPdfService } from './astrologer-kundli-report-pdf.service';

describe('confirmed test report delivery exclusion', () => {
  const fixture = {
    id: 'fixture-report',
    callSessionId: 'fixture-call',
    customerUserId: 'owner',
    astrologerId: 'author',
    status: AstrologerKundliReportStatus.FINAL,
    title: 'Synthetic fixture',
    summary: 'Unit-test content only',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    finalizedAt: new Date('2026-01-01T00:00:00Z'),
  };
  const before = process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256;
  afterEach(() => {
    if (before === undefined)
      delete process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256;
    else process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256 = before;
  });
  it('excludes only the reviewed exact record and does not mutate it', () => {
    const original = JSON.stringify(fixture),
      pin = manualReportFingerprint(fixture);
    expect(isConfirmedTestManualReport(fixture, pin)).toBe(true);
    expect(
      isConfirmedTestManualReport(
        { ...fixture, summary: 'Genuine edited content' },
        pin,
      ),
    ).toBe(false);
    expect(
      isConfirmedTestManualReport({ ...fixture, id: 'different-report' }, pin),
    ).toBe(false);
    expect(
      isConfirmedTestManualReport(
        { ...fixture, customerUserId: 'different-owner' },
        pin,
      ),
    ).toBe(false);
    expect(JSON.stringify(fixture)).toBe(original);
  });
  it('never uses a broad test keyword or hides unconfigured reports', () => {
    expect(
      isConfirmedTestManualReport(
        { ...fixture, title: 'A legitimate medical test discussion' },
        '',
      ),
    ).toBe(false);
    expect(isConfirmedTestManualReport(fixture, '')).toBe(false);
  });
  it('fails closed on malformed exclusion configuration', () => {
    expect(() =>
      isConfirmedTestManualReport(fixture, 'not-a-fingerprint'),
    ).toThrow();
  });
  it('filters Customer delivery while preserving professional audit retrieval and rows', async () => {
    process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256 =
      manualReportFingerprint(fixture);
    const genuine = {
        ...fixture,
        id: 'genuine-report',
        title: 'Recorded guidance',
      },
      findMany = jest.fn().mockResolvedValue([fixture, genuine]);
    const service = new AstrologerKundliReportService({
      astrologerKundliReport: { findMany },
    } as never);
    await expect(service.listFinalForCustomer('owner')).resolves.toEqual([
      genuine,
    ]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          customerUserId: 'owner',
          status: AstrologerKundliReportStatus.FINAL,
        },
      }),
    );
    await expect(service.listForAstrologer('author')).resolves.toEqual([
      fixture,
      genuine,
    ]);
  });
  it('blocks quarantined PDF delivery and still rejects a foreign caller before rendering', async () => {
    process.env.KUNDLI_CONFIRMED_TEST_REPORT_SHA256 =
      manualReportFingerprint(fixture);
    const service = new AstrologerKundliReportPdfService({
      astrologerKundliReport: {
        findUnique: jest.fn().mockResolvedValue(fixture),
      },
    } as never);
    await expect(
      service.generateForAuthenticatedUser({
        reportId: fixture.id,
        authenticatedUserId: 'owner',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.generateForAuthenticatedUser({
        reportId: fixture.id,
        authenticatedUserId: 'foreign',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
