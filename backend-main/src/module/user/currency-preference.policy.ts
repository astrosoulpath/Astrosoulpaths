import { CountryCurrencyResolver } from '../payments/pricing/country-currency.resolver';
const supported = new Set(['INR','USD','GBP','EUR','CAD','AUD','AED','JPY','SGD','NZD','CHF','HKD','MYR','SAR','QAR','KWD','BHD','OMR','ZAR']);
export function resolveCurrencyPreference(input: { savedCurrency?: string | null; accountCountry?: string | null; browserLocale?: string | null; defaultCurrency?: string }) {
  if (input.savedCurrency && supported.has(input.savedCurrency)) return { currency: input.savedCurrency, source: 'SAVED_PREFERENCE' };
  if (CountryCurrencyResolver.isKnownCountry(input.accountCountry)) return { currency: CountryCurrencyResolver.resolve(input.accountCountry), source: 'ACCOUNT_COUNTRY' };
  try {
    const locale = input.browserLocale?.split(',')[0].split(';')[0].trim();
    const region = locale ? new Intl.Locale(locale).region : undefined;
    if (CountryCurrencyResolver.isKnownCountry(region)) return { currency: CountryCurrencyResolver.resolve(region), source: 'BROWSER_LOCALE_HINT' };
  } catch { /* An invalid hint never changes an account or financial amount. */ }
  return { currency: input.defaultCurrency && supported.has(input.defaultCurrency) ? input.defaultCurrency : 'USD', source: 'DEFAULT' };
}
