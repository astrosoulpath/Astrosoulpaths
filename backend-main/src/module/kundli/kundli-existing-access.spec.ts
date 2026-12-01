import { ForbiddenException } from '@nestjs/common';
import { KundliService } from './kundli.service';
import { requirePersonalKundliContext } from './customer-kundli-context';

describe('personal Customer context and canonical Kundli entitlement', () => {
  function setup(existing = false) {
    const saved = {
      userId: 'canonical-synthetic',
      report: {
        provider: 'local-vedic',
        analysis: { career: 'Stored interpretation' },
      },
    };
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(existing ? [{ response: saved }] : [])
        .mockResolvedValue([{ eligible: 1 }]),
      $executeRaw: jest.fn(),
    };
    const user = {
      id: 'canonical-synthetic',
      isActive: true,
      isBlocked: false,
      isAstrologer: true,
      userProfile: {
        id: 'profile',
        fullName: 'Synthetic Unit Customer',
        gender: 'OTHER',
        dateOfBirth: new Date('1995-08-15T00:00:00Z'),
        timeOfBirth: '10:30',
        latitude: 26.59357,
        longitude: 85.4906,
        timezone: 5.5,
        timezoneName: 'Asia/Kolkata',
        city: 'Sitamarhi',
      },
    };
    const prisma = {
      userAuthIdentity: {
        findUnique: jest.fn().mockResolvedValue({ userId: user.id }),
      },
      user: { findFirst: jest.fn().mockResolvedValue(user) },
      $transaction: jest.fn(
        async (work: (transaction: typeof tx) => Promise<unknown>) => work(tx),
      ),
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValue([{ eligible: 1 }]),
    };
    const ai = { generateAnalysis: jest.fn() },
      provider = { generate: jest.fn() };
    const service = new KundliService(
      {} as never,
      ai as never,
      prisma as never,
      provider as never,
    );
    return { service, prisma, tx, user, ai, provider, saved };
  }
  it('returns the immutable report for the same dual-role owner without writes or AI', async () => {
    const f = setup(true);
    await expect(
      f.service.generateMyKundli('verified-subject', 'en'),
    ).resolves.toBe(f.saved);
    expect(f.tx.$executeRaw).not.toHaveBeenCalled();
    expect(f.ai.generateAnalysis).not.toHaveBeenCalled();
    expect(f.provider.generate).not.toHaveBeenCalled();
  });
  it('allows one eligible personal calculation despite an additional Astrologer profile', async () => {
    const f = setup();
    const calculate = jest
      .spyOn(f.service, 'generateReport')
      .mockResolvedValue({
        kundli: { id: 'unit-chart' },
        report: { provider: 'local-vedic' },
        source: 'provider',
      } as never);
    const result = await f.service.generateMyKundli('verified-subject', 'en');
    expect(result.userId).toBe(f.user.id);
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(f.tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(f.user.isAstrologer).toBe(true);
  });
  it('preserves historical HOLDs even for a verified dual-role Customer', async () => {
    const f = setup();
    f.tx.$queryRaw
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const calculate = jest.spyOn(f.service, 'generateReport');
    await expect(
      f.service.generateMyKundli('verified-subject', 'en'),
    ).rejects.toMatchObject({
      response: { code: 'CUSTOMER_KUNDLI_HISTORY_REVIEW_REQUIRED' },
    });
    expect(calculate).not.toHaveBeenCalled();
    expect(f.tx.$executeRaw).not.toHaveBeenCalled();
  });
  it('reports personal eligibility without requiring professional registration or subscription', async () => {
    const f = setup();
    await expect(
      f.service.getMyKundliAccess('verified-subject'),
    ).resolves.toEqual({ status: 'ELIGIBLE', existing: null });
    expect(f.prisma.$transaction).not.toHaveBeenCalled();
  });
  it('supports verified Customer context and existing Flutter legacy bearer contracts', () => {
    expect(() =>
      requirePersonalKundliContext({
        sub: 'verified-subject',
        asp_context: 'customer',
      }),
    ).not.toThrow();
    expect(() =>
      requirePersonalKundliContext({ sub: 'verified-subject' }),
    ).not.toThrow();
  });
  it.each(['astrologer', 'admin'])(
    'rejects explicit %s context instead of silently switching portals',
    (context) => {
      expect(() =>
        requirePersonalKundliContext({
          sub: 'verified-subject',
          asp_context: context,
        }),
      ).toThrow(ForbiddenException);
    },
  );
});
