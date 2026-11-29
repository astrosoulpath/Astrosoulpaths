import { Prisma } from '@prisma/client';
import { FxRateService } from './fx-rate.service';
import { LocalizedPricingService } from './localized-pricing.service';
import { resolveCurrencyPreference } from '../../user/currency-preference.policy';

describe('International display and native financial safety', () => {
  afterEach(() => jest.restoreAllMocks());
  it('prioritizes explicit preference, account country, locale, safe default', () => {
    expect(resolveCurrencyPreference({ savedCurrency:'GBP',accountCountry:'IN',browserLocale:'en-US' })).toEqual({currency:'GBP',source:'SAVED_PREFERENCE'});
    expect(resolveCurrencyPreference({ accountCountry:'JP',browserLocale:'en-US' })).toEqual({currency:'JPY',source:'ACCOUNT_COUNTRY'});
    expect(resolveCurrencyPreference({ browserLocale:'en-CA' })).toEqual({currency:'CAD',source:'BROWSER_LOCALE_HINT'});
    expect(resolveCurrencyPreference({ browserLocale:'not a locale',defaultCurrency:'INR' })).toEqual({currency:'INR',source:'DEFAULT'});
  });
  it('same-currency display needs no external rate and preserves exact identity', async () => {
    const fetcher=jest.spyOn(global,'fetch');
    expect((await new FxRateService().getRate('INR','INR')).rateDecimal).toBe('1');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([Date.now()/1000-172800,Date.now()/1000+3600])('rejects stale or future provider evidence %s', async timestamp => {
    const previous=process.env.OPEN_EXCHANGE_RATES_APP_ID;process.env.OPEN_EXCHANGE_RATES_APP_ID='synthetic-key-only';
    jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({base:'USD',timestamp,rates:{USD:1,INR:80}})} as Response);
    try { await expect(new FxRateService().getRate('USD','INR')).rejects.toThrow('invalid response'); }
    finally {if(previous===undefined)delete process.env.OPEN_EXCHANGE_RATES_APP_ID;else process.env.OPEN_EXCHANGE_RATES_APP_ID=previous;}
  });
  it('cross-rate uses an exact decimal without changing global arithmetic precision', async () => {
    const previous=process.env.OPEN_EXCHANGE_RATES_APP_ID;process.env.OPEN_EXCHANGE_RATES_APP_ID='synthetic-key-only';
    const precision=Prisma.Decimal.precision;
    jest.spyOn(global,'fetch').mockResolvedValue({ok:true,json:async()=>({base:'USD',timestamp:Math.floor(Date.now()/1000),rates:{USD:1,INR:3,GBP:1}})} as Response);
    try {const result=await new FxRateService().getRate('INR','GBP');expect(result.rateDecimal).toMatch(/^0\.333333333333333333333333/);expect(Prisma.Decimal.precision).toBe(precision);}
    finally {if(previous===undefined)delete process.env.OPEN_EXCHANGE_RATES_APP_ID;else process.env.OPEN_EXCHANGE_RATES_APP_ID=previous;}
  });
  it('OMR uses three decimals while the INR3500 base remains unchanged',async()=>{
    const fx={getRate:jest.fn().mockResolvedValue({rate:0.1,rateDecimal:'0.1001',source:'openexchangerates',providerTimestamp:new Date()})};
    const quote=await new LocalizedPricingService(fx as unknown as FxRateService).quotePrice({baseAmount:'3500.00',baseCurrency:'INR',countryCode:'OM'});
    expect(quote.baseAmount).toBe('3500.00');expect(quote.baseCurrency).toBe('INR');expect(quote.amount).toBe('350.350');expect(quote.currency).toBe('OMR');
  });
});
