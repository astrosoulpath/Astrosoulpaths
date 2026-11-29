export type CurrencyPreferenceInput = { currency: string; countryCode?: string };
export type CurrencyPreferenceData = {
  currency: string; countryCode: string | null; source: string;
  storageReady: boolean; settlementChanged: false;
};
const currencies = new Set(['INR','USD','GBP','EUR','CAD','AUD','AED','JPY','SGD','NZD','CHF','HKD','MYR','SAR','QAR','KWD','BHD','OMR','ZAR']);
const sources = new Set(['SAVED_PREFERENCE','ACCOUNT_COUNTRY','BROWSER_LOCALE_HINT','DEFAULT']);
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Currency response could not be verified.');
  return value as Record<string, unknown>;
}
export function readCurrencyPreference(payload: unknown): CurrencyPreferenceData {
  const response = record(payload), data = record(response.data);
  if (response.success !== true || typeof data.currency !== 'string' || !currencies.has(data.currency)
      || typeof data.source !== 'string' || !sources.has(data.source)
      || typeof data.storageReady !== 'boolean' || data.settlementChanged !== false
      || !(data.countryCode === null || typeof data.countryCode === 'string' && /^[A-Z]{2}$/.test(data.countryCode))) {
    throw Error('Currency response could not be verified.');
  }
  return data as CurrencyPreferenceData;
}
export function preferenceStatus(data: CurrencyPreferenceData) {
  if (!data.storageReady) return 'Saving currency preferences is temporarily unavailable.';
  return data.source === 'SAVED_PREFERENCE'
    ? 'Your saved preference changes display only.'
    : 'No currency preference is saved yet. The selection shown is a suggestion.';
}
/** PATCH and a separate uncached GET must agree before the interface says saved. */
export async function saveConfirmedCurrencyPreference(
  wanted: CurrencyPreferenceInput,
  request: (method: 'PATCH'|'GET', body?: CurrencyPreferenceInput) => Promise<unknown>,
  ownerCurrent: () => boolean,
) {
  if (!currencies.has(wanted.currency) || wanted.countryCode !== undefined && !/^[A-Z]{2}$/.test(wanted.countryCode)) {
    throw Error('Choose a supported country and currency.');
  }
  const verify = (payload: unknown) => {
    if (!ownerCurrent()) throw Error('Account changed. Your save could not be confirmed.');
    const data = readCurrencyPreference(payload);
    if (!data.storageReady || data.source !== 'SAVED_PREFERENCE' || data.currency !== wanted.currency
        || wanted.countryCode !== undefined && data.countryCode !== wanted.countryCode) {
      throw Error('The stored preference did not match your selection. Saving was not confirmed.');
    }
    return data;
  };
  if (!ownerCurrent()) throw Error('Sign in again to save your preference.');
  verify(await request('PATCH', wanted));
  if (!ownerCurrent()) throw Error('Account changed. Your save could not be confirmed.');
  return verify(await request('GET'));
}
