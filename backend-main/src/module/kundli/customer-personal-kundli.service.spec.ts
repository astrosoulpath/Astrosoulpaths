jest.mock('../../common/guards/supabase-auth.guard', () => ({
  SupabaseAuthGuard: class UnitGuard {},
}));
import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { CustomerPersonalKundliService } from './customer-personal-kundli.service';
import { CustomerPersonalKundliController } from './customer-personal-kundli.controller';
import { CustomerPersonalKundliDto } from './customer-personal-kundli.dto';
import { requirePersonalKundliContext } from './customer-kundli-context';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { KundliService } from './kundli.service';

const dto: CustomerPersonalKundliDto = {
  name: 'Synthetic Customer',
  gender: 'OTHER',
  dob: '1994-04-17',
  tob: '06:23',
  lat: 26.59357,
  lon: 85.4906,
  timezone: 5.5,
  timezoneName: 'Asia/Kolkata',
  birthPlace: 'Sitamarhi, Bihar, India',
  lang: 'en',
  consent: true,
};
function setup() {
  const reads: string[] = [],
    writes: string[] = [];
  const user = {
    id: 'canonical-customer',
    isActive: true,
    isBlocked: false,
    UserPreference: null,
    userProfile: { id: 'profile' },
  };
  const state = {
    users: [user],
    rows: [] as Array<{
      id: string;
      response: Record<string, unknown>;
      createdAt: Date;
    }>,
    legacy: [] as Array<{ response: Record<string, unknown> }>,
    recent: 0,
  };
  const query = jest.fn((sql: string) => {
    reads.push(sql);
    if (sql.includes('count(*)'))
      return Promise.resolve([{ count: state.recent }]);
    if (sql.includes('"CustomerPersonalKundli"'))
      return Promise.resolve(state.rows);
    if (sql.includes('"CustomerFreeKundli"'))
      return Promise.resolve(state.legacy);
    return Promise.resolve([]);
  });
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $queryRawUnsafe: query,
    $executeRawUnsafe: jest.fn((sql: string) => {
      writes.push(sql);
      return Promise.resolve(1);
    }),
  };
  const prisma = {
    userAuthIdentity: { findUnique: jest.fn().mockResolvedValue(null) },
    user: { findMany: jest.fn(() => Promise.resolve(state.users)) },
    kundliData: { findUnique: jest.fn().mockResolvedValue(null) },
    $queryRawUnsafe: query,
    $transaction: jest.fn((fn: (value: typeof tx) => unknown) =>
      Promise.resolve(fn(tx)),
    ),
  };
  const calculation = {
    generateReport: jest.fn().mockResolvedValue({
      kundli: { id: 'calculated-chart' },
      report: { provider: 'local-vedic' },
      source: 'provider',
    }),
  };
  const service = new CustomerPersonalKundliService(
    prisma as unknown as PrismaService,
    calculation as unknown as KundliService,
  );
  return { service, state, reads, writes, prisma, tx, calculation };
}
describe('Unlimited website personal Kundli; legacy records and professional policy stay separate', () => {
  const original = process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED;
  beforeEach(() => {
    process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED = 'true';
  });
  afterAll(() => {
    if (original === undefined)
      delete process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED;
    else process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED = original;
  });
  it('previously held canonical Customer is eligible without an eligibility mutation', async () => {
    const h = setup();
    expect(await h.service.access('canonical-customer')).toMatchObject({
      status: 'ELIGIBLE',
      policy: 'UNLIMITED_FREE_PERSONAL',
    });
    expect(
      h.reads.some((s) => s.includes('Eligibility') || s.includes('Cutover')),
    ).toBe(false);
    expect(h.writes).toHaveLength(0);
  });
  it('inactive Customers remain rejected', async () => {
    const h = setup();
    h.state.users[0].isActive = false;
    await expect(h.service.access('canonical-customer')).rejects.toThrow(
      ForbiddenException,
    );
  });
  it('ambiguous canonical mappings remain rejected', async () => {
    const h = setup();
    h.state.users.push({ ...h.state.users[0], id: 'another-customer' });
    await expect(h.service.access('canonical-customer')).rejects.toThrow(
      ForbiddenException,
    );
  });
  it('activation remains default-off', async () => {
    delete process.env.CUSTOMER_PERSONAL_KUNDLI_ENABLED;
    await expect(setup().service.access('canonical-customer')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
  it('requires explicit consent before calculation', async () => {
    const h = setup();
    await expect(
      h.service.generate('canonical-customer', { ...dto, consent: false }),
    ).rejects.toThrow('Confirm');
    expect(h.calculation.generateReport).not.toHaveBeenCalled();
  });
  it('rejects impossible dates before creating a report', async () => {
    const h = setup();
    await expect(
      h.service.generate('canonical-customer', { ...dto, dob: '2024-02-31' }),
    ).rejects.toThrow('invalid');
    expect(h.writes).toHaveLength(0);
  });
  it('rejects conflicting historical timezone offsets', async () => {
    const h = setup();
    await expect(
      h.service.generate('canonical-customer', { ...dto, timezone: 0 }),
    ).rejects.toThrow();
    expect(h.calculation.generateReport).not.toHaveBeenCalled();
  });
  it('reuses identical owned snapshots even when the new-report rate limit is reached', async () => {
    const h = setup();
    h.state.recent = 5;
    h.state.rows = [
      {
        id: 'saved-id',
        createdAt: new Date(),
        response: {
          userId: 'canonical-customer',
          personalReportId: 'saved-id',
          report: {},
        },
      },
    ];
    const r = await h.service.generate('canonical-customer', dto);
    expect(r.personalReportId).toBe('saved-id');
    expect(h.calculation.generateReport).not.toHaveBeenCalled();
    expect(h.writes.some((s) => s.startsWith('INSERT'))).toBe(false);
  });
  it('new reports explicitly disable AI and scope cache ownership', async () => {
    const h = setup();
    const r = await h.service.generate('canonical-customer', dto);
    expect(r.userId).toBe('canonical-customer');
    expect(h.calculation.generateReport.mock.calls[0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: 'canonical-customer' }),
        'en',
        expect.objectContaining({
          skipAiAnalysis: true,
          personalCacheOwner: 'canonical-customer',
        }),
      ]),
    );
    expect(h.writes.filter((s) => s.startsWith('INSERT'))).toHaveLength(1);
    expect(h.writes.some((s) => /UPDATE|DELETE/.test(s))).toBe(false);
  });
  it('burst control rejects only new distinct reports, not lifetime access', async () => {
    const h = setup();
    h.state.recent = 5;
    await expect(
      h.service.generate('canonical-customer', dto),
    ).rejects.toMatchObject({ status: 429 });
    expect(h.calculation.generateReport).not.toHaveBeenCalled();
  });
  it('a foreign returned snapshot is not delivered', async () => {
    const h = setup();
    h.state.rows = [
      {
        id: 'foreign',
        createdAt: new Date(),
        response: { userId: 'another-customer' },
      },
    ];
    await expect(
      h.service.read('canonical-customer', 'foreign'),
    ).rejects.toThrow(NotFoundException);
  });
  it('new website endpoints cannot turn a professional context into Customer access', async () => {
    const controller = new CustomerPersonalKundliController(
      {} as CustomerPersonalKundliService,
      {} as never,
      {} as never,
    );
    await expect(
      controller.access({
        sub: 'canonical-customer',
        asp_context: 'astrologer',
      }),
    ).rejects.toThrow(ForbiddenException);
  });
  it('legacy Flutter token policy is untouched; it cannot silently enter the new website contract', async () => {
    expect(() =>
      requirePersonalKundliContext({ sub: 'canonical-customer' }),
    ).not.toThrow();
    const controller = new CustomerPersonalKundliController(
      {} as CustomerPersonalKundliService,
      {} as never,
      {} as never,
    );
    await expect(
      controller.access({ sub: 'canonical-customer' }),
    ).rejects.toThrow(ForbiddenException);
  });
  it('DTO rejects client-supplied ownership and false consent', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    await expect(
      pipe.transform(
        { ...dto, userId: 'another-customer' },
        { type: 'body', metatype: CustomerPersonalKundliDto },
      ),
    ).rejects.toThrow();
    await expect(
      pipe.transform(
        { ...dto, consent: false },
        { type: 'body', metatype: CustomerPersonalKundliDto },
      ),
    ).rejects.toThrow();
  });
});
