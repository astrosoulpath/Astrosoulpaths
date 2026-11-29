/** Exact display of the stored currency. Never converts, estimates or mutates money. */
const locales: Record<string, string> = { IN:'en-IN', US:'en-US', GB:'en-GB', FR:'fr-FR', DE:'de-DE', CA:'en-CA', AU:'en-AU', AE:'en-AE', JP:'ja-JP', SG:'en-SG', NZ:'en-NZ', CH:'de-CH', HK:'en-HK', KW:'ar-KW', BH:'ar-BH', OM:'ar-OM', ZA:'en-ZA' };
const fallbackCurrencies = new Set(['INR','USD','GBP','EUR','CAD','AUD','AED','JPY','SGD','NZD','CHF','HKD','MYR','SAR','QAR','KWD','BHD','OMR','ZAR']);
export function currencyLocale(countryCode?: unknown) { return typeof countryCode === 'string' ? locales[countryCode.toUpperCase()] ?? 'en-US' : 'en-US'; }
export function currencyDigits(currency: string) {
  const available = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  const known = available ? available('currency').includes(currency) : fallbackCurrencies.has(currency);
  if (!known) throw Error('Unsupported currency');
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
}
export function storedMinorUnits(value: unknown, currency: string): bigint {
  if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) throw Error('Unsafe amount');
  if (typeof value !== 'string' && typeof value !== 'number') throw Error('Invalid amount');
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(value));
  if (!match) throw Error('Invalid amount');
  const digits = currencyDigits(currency), fraction = match[3] ?? '';
  if (/[^0]/.test(fraction.slice(digits))) throw Error('Stored amount exceeds currency precision');
  const minor = BigInt(match[2]) * BigInt(10) ** BigInt(digits) + BigInt(fraction.slice(0, digits).padEnd(digits, '0') || '0');
  return match[1] ? -minor : minor;
}
export function formatStoredMoney(value: unknown, currency: unknown, countryCode?: unknown, display: "code" | "symbol" = "code") {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return 'Unavailable';
  try {
    const minor = storedMinorUnits(value, currency), digits = currencyDigits(currency), scale = BigInt(10) ** BigInt(digits), negative = minor < BigInt(0), absolute = negative ? -minor : minor;
    const whole = absolute / scale, fraction = String(absolute % scale).padStart(digits, '0');
    const formatter = new Intl.NumberFormat(currencyLocale(countryCode), { style:'currency', currency, currencyDisplay:display });
    const integer = negative ? whole === BigInt(0) ? -0 : -whole : whole;
    return formatter.formatToParts(integer).map(part => part.type === 'fraction' ? fraction : part.value).join('');
  } catch { return 'Unavailable'; }
}
