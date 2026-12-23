import { COUNTRY_PROFILES, type ResidencyRegion } from '@frd/domain';

export interface Route { region: ResidencyRegion; databaseUrlEnv: string; queue: string; quarantineBucket: string; cleanBucket: string }
/** Names only. Nothing is deployed, and the country to region map is a demo choice. */
export function routeFor(country: string): Route {
  const region = COUNTRY_PROFILES[country]?.residency;
  if (!region) throw new Error(`No data region is set for country "${country}"`);
  return { region, databaseUrlEnv: `FRD_DATABASE_URL_${region.toUpperCase().replace('-', '_')}`, queue: `frd-${region}-notifications`, quarantineBucket: `frd-${region}-quarantine`, cleanBucket: `frd-${region}-clean` };
}
