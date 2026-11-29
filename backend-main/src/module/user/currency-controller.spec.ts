import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { CurrencyController } from './currency.controller';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { UserService } from './user.service';
import type { FxRateService } from '../payments/pricing/fx-rate.service';

// Persistence-unit scope: real HTTP auth guards are exercised separately.
// These SDKs must not initialize or contact identity providers in this unit suite.
jest.mock('firebase-admin/app', () => ({ cert: jest.fn(), getApps: jest.fn(() => []), initializeApp: jest.fn() }));
jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));
jest.mock('jose', () => ({}));

describe('Currency persistence confirmation and canonical ownership', () => {
  const original = process.env.CURRENCY_PREFERENCES_SCHEMA_READY;
  const originalFx = process.env.DISPLAY_FX_ENABLED;
  afterEach(() => { if (original === undefined) delete process.env.CURRENCY_PREFERENCES_SCHEMA_READY; else process.env.CURRENCY_PREFERENCES_SCHEMA_READY = original; if (originalFx === undefined) delete process.env.DISPLAY_FX_ENABLED; else process.env.DISPLAY_FX_ENABLED = originalFx; });
  function fixture() {
    const db = { user: { findUnique: jest.fn().mockResolvedValue({ id: 'synthetic-canonical', isActive: true, isBlocked: false }) }, userProfile: { findUnique: jest.fn().mockResolvedValue({ residenceCountryCode: 'IN' }) }, $executeRaw: jest.fn().mockResolvedValue(1), $queryRaw: jest.fn().mockResolvedValue([{ currency: 'INR', countryCode: 'IN' }]) };
    const users = { getUserWithRelations: jest.fn((subject: string) => db.user.findUnique({where:{supabaseId:subject}})) };
    const fx = { getRate: jest.fn().mockResolvedValue({rate:0.01,rateDecimal:'0.01',source:'openexchangerates',providerTimestamp:new Date()}) };
    return { db, users, fx, controller: new CurrencyController(db as unknown as PrismaService, users as unknown as UserService, fx as unknown as FxRateService) };
  }
  it('requires the explicit schema gate before any write', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'false'; const { db, controller } = fixture();
    await expect(controller.save({ sub: 'verified-subject' }, { currency: 'INR' })).rejects.toBeInstanceOf(ServiceUnavailableException); expect(db.$executeRaw).not.toHaveBeenCalled();
  });
  it('rejects zero affected rows even without a SQL exception', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const { db, controller } = fixture(); db.$executeRaw.mockResolvedValue(0);
    await expect(controller.save({ sub: 'verified-subject' }, { currency: 'INR' })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('rejects a missing persisted row instead of returning a resolved default', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const { db, controller } = fixture(); db.$queryRaw.mockResolvedValue([]);
    await expect(controller.save({ sub: 'verified-subject' }, { currency: 'INR' })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('confirms actual stored currency and country', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const { db, controller } = fixture(); db.$queryRaw.mockResolvedValue([{ currency: 'USD', countryCode: 'US' }]);
    const result = await controller.save({ sub: 'verified-subject' }, { currency: 'USD', countryCode: 'US' }); expect(result.data.source).toBe('SAVED_PREFERENCE'); expect(result.data.currency).toBe('USD'); expect(result.data.settlementChanged).toBe(false);
  });
  it('uses canonical server identity and never a supplied owner field', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const { db, controller } = fixture();
    await controller.save({ sub: 'verified-subject' }, { currency: 'INR', userId: 'different-owner' } as Parameters<CurrencyController['save']>[1]);
    expect(db.user.findUnique.mock.calls[0][0].where).toEqual({ supabaseId: 'verified-subject' }); expect(db.$executeRaw.mock.calls[0][1]).toBe('synthetic-canonical');
  });
  it('blocked accounts cannot write preferences', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const { db, controller } = fixture(); db.user.findUnique.mockResolvedValue({ id: 'synthetic-canonical', isActive: true, isBlocked: true });
    await expect(controller.save({ sub: 'verified-subject' }, { currency: 'INR' })).rejects.toBeInstanceOf(BadRequestException); expect(db.$executeRaw).not.toHaveBeenCalled();
  });
  it('native currency needs no external quote', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY = 'true'; const {controller,fx}=fixture(); const response=await controller.displayRate({sub:'verified-subject'},'INR');expect(response.data.available).toBe(true);expect(fx.getRate).not.toHaveBeenCalled();
  });
  it('cross-currency display fails closed while live FX is disabled', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY='true';process.env.DISPLAY_FX_ENABLED='false';const {controller,db,fx}=fixture();db.$queryRaw.mockResolvedValue([{currency:'USD',countryCode:'US'}]);const response=await controller.displayRate({sub:'verified-subject'},'INR');expect(response.data.available).toBe(false);expect(fx.getRate).not.toHaveBeenCalled();
  });
  it('uses a mocked provider quote only when explicitly enabled', async () => {
    process.env.CURRENCY_PREFERENCES_SCHEMA_READY='true';process.env.DISPLAY_FX_ENABLED='true';const {controller,db,fx}=fixture();db.$queryRaw.mockResolvedValue([{currency:'USD',countryCode:'US'}]);const response=await controller.displayRate({sub:'verified-subject'},'INR');expect(response.data.available).toBe(true);expect(fx.getRate).toHaveBeenCalledWith('INR','USD');expect(response.data.settlementChanged).toBe(false);
  });
});
