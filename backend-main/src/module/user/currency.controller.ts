import { UserService } from './user.service';
import { FxRateService } from '../payments/pricing/fx-rate.service';
import { resolveCurrencyPreference } from "./currency-preference.policy";
import { BadRequestException, Body, Controller, Get, Header, Headers, Patch, Query, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, isISO31661Alpha2 } from 'class-validator';
import type { JWTPayload } from 'jose';
import { Prisma } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SupabaseAuthGuard } from '../../common/guards/supabase-auth.guard';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

export const preferenceCurrencies = ['INR','USD','GBP','EUR','CAD','AUD','AED','JPY','SGD','NZD','CHF','HKD','MYR','SAR','QAR','KWD','BHD','OMR','ZAR'] as const;
class CurrencyPreferenceDto {
  @IsIn(preferenceCurrencies) currency!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{2}$/) countryCode?: string;
}

/** Preferences affect display only, never ledger, charge or settlement currency. */
@Controller('currency')
@UseGuards(SupabaseAuthGuard)
export class CurrencyController {
  constructor(private readonly db: PrismaService, private readonly users: UserService, private readonly fx: FxRateService) {}
  private async owner(subject: unknown) {
    if (typeof subject !== 'string' || !subject) throw new BadRequestException('Verified identity is required');
    const user = await this.users.getUserWithRelations(subject);
    if (!user?.isActive || user.isBlocked) throw new BadRequestException('Account unavailable');
    return user.id;
  }

  @Get('preferences')
  @Header('Cache-Control', 'private, no-store')
  async read(@CurrentUser() subject: JWTPayload, @Headers('accept-language') browserLocale?: string) {
    const id = await this.owner(subject.sub);
    const profile = await this.db.userProfile.findUnique({ where: { userId: id }, select: { residenceCountryCode: true } });
    const ready = process.env.CURRENCY_PREFERENCES_SCHEMA_READY === 'true';
    let saved: { currency: string; countryCode: string | null } | undefined;
    if (ready) {
      try { [saved] = await this.db.$queryRaw<Array<{ currency: string; countryCode: string | null }>>`SELECT currency,"countryCode" FROM public."CurrencyPreference" WHERE "userId"=${id}`; }
      catch { throw new ServiceUnavailableException('Currency preferences are temporarily unavailable'); }
    }
    const country = saved?.countryCode ?? profile?.residenceCountryCode ?? null;
    const preference = resolveCurrencyPreference({ savedCurrency: saved?.currency, accountCountry: country, browserLocale, defaultCurrency: process.env.DISPLAY_DEFAULT_CURRENCY });
    return { success: true, data: {
      ...preference, countryCode: country,
      storageReady: ready, supportedCurrencies: preferenceCurrencies,
      conversionAvailable: false, settlementChanged: false,
    } };
  }

  @Get('display-rate')
  @Header('Cache-Control', 'private, no-store')
  async displayRate(@CurrentUser() subject: JWTPayload, @Query('base') base: string) {
    const preference = await this.read(subject);
    if (!(preferenceCurrencies as readonly string[]).includes(base)) throw new BadRequestException('Unsupported source currency');
    const target = preference.data.currency;
    const binding = { baseCurrency: base, targetCurrency: target, displayOnly: true, settlementChanged: false };
    if (base === target) return { success: true, data: { ...binding, available: true, rateDecimal: '1', source: 'native', providerTimestamp: new Date().toISOString() } };
    if (process.env.DISPLAY_FX_ENABLED !== 'true') return { success: true, data: { ...binding, available: false, reason: 'PROVIDER_NOT_ENABLED' } };
    try {
      const rate = await this.fx.getRate(base, target);
      return { success: true, data: { ...binding, available: true, rateDecimal: rate.rateDecimal ?? String(rate.rate), source: rate.source, providerTimestamp: rate.providerTimestamp.toISOString() } };
    } catch { return { success: true, data: { ...binding, available: false, reason: 'VERIFIED_RATE_UNAVAILABLE' } }; }
  }

  @Patch('preferences')
  @Header('Cache-Control', 'private, no-store')
  async save(@CurrentUser() subject: JWTPayload, @Body() body: CurrencyPreferenceDto) {
    const id = await this.owner(subject.sub);
    if (body.countryCode && !isISO31661Alpha2(body.countryCode)) throw new BadRequestException('Choose a valid country');
    if (process.env.CURRENCY_PREFERENCES_SCHEMA_READY !== 'true') throw new ServiceUnavailableException('Currency preference storage awaits the reviewed schema upgrade');
    try {
      const changed = await this.db.$executeRaw`INSERT INTO public."CurrencyPreference" ("userId",currency,"countryCode") VALUES (${id},${body.currency},${body.countryCode ?? null}) ON CONFLICT ("userId") DO UPDATE SET currency=EXCLUDED.currency,"countryCode"=EXCLUDED."countryCode","updatedAt"=(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`;
      if (changed !== 1) throw new ServiceUnavailableException('Currency preference persistence was not confirmed');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) throw new ServiceUnavailableException('Currency preference storage is unavailable');
      throw error;
    }
    const stored = await this.read(subject);
    if (stored.data.source !== 'SAVED_PREFERENCE' || stored.data.currency !== body.currency ||
        (body.countryCode !== undefined && stored.data.countryCode !== body.countryCode)) {
      throw new ServiceUnavailableException('Currency preference persistence was not confirmed');
    }
    return stored;
  }
}
