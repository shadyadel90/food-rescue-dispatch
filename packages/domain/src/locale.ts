export interface CountryProfile { country: string; defaultLocale: string; dir: 'rtl' | 'ltr'; currency: string; units: 'metric' | 'imperial'; residency: ResidencyRegion }
export type ResidencyRegion = 'eu-central' | 'me-central' | 'us-east';
/** Residency is a demo routing choice, not a legal finding about where data must live. */
export const COUNTRY_PROFILES: Readonly<Record<string, CountryProfile>> = {
  EG: { country: 'EG', defaultLocale: 'ar-EG', dir: 'rtl', currency: 'EGP', units: 'metric', residency: 'me-central' },
  GB: { country: 'GB', defaultLocale: 'en-GB', dir: 'ltr', currency: 'GBP', units: 'imperial', residency: 'eu-central' },
  DE: { country: 'DE', defaultLocale: 'en-GB', dir: 'ltr', currency: 'EUR', units: 'metric', residency: 'eu-central' },
  US: { country: 'US', defaultLocale: 'en-US', dir: 'ltr', currency: 'USD', units: 'imperial', residency: 'us-east' },
};
export const isE164 = (s: string): boolean => /^\+[1-9]\d{6,14}$/.test(s);
export function formatDistance(meters: number, country: string, locale: string): string {
  const imperial = COUNTRY_PROFILES[country]?.units === 'imperial';
  return new Intl.NumberFormat(locale, { style: 'unit', unit: imperial ? 'mile' : 'kilometer', unitDisplay: 'short', maximumFractionDigits: 1 }).format(meters / (imperial ? 1609.344 : 1000));
}
