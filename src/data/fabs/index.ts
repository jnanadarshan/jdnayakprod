/**
 * World Fab Tracker data: the WFE hub fab list joined with map coordinates, so the two apps
 * cannot drift apart. Coordinates are approximate and not yet verified against a source:
 * 'site' means near the campus, 'city' means only the town is placed. Phases that share a
 * campus are offset slightly so each marker can be clicked.
 */
import { logosFor } from '~/data/logos';
import { fabs, meta, type Fab } from '~/data/wfe';

export type Precision = 'site' | 'city';

const locations: Record<string, [lat: number, lng: number, country: string, precision: Precision]> = {
  'tsmc-az-p1': [33.775, -112.158, 'United States', 'site'],
  'tsmc-az-p2': [33.775, -112.151, 'United States', 'site'],
  'tsmc-az-p3': [33.769, -112.154, 'United States', 'site'],
  'tsmc-f20': [24.76, 121.01, 'Taiwan', 'site'],
  'tsmc-f22': [22.71, 120.31, 'Taiwan', 'site'],
  'jasm-1': [32.886, 130.842, 'Japan', 'site'],
  'jasm-2': [32.882, 130.849, 'Japan', 'site'],
  esmc: [51.125, 13.715, 'Germany', 'site'],
  'samsung-taylor': [30.54, -97.44, 'United States', 'site'],
  'samsung-p4': [37.02, 127.05, 'South Korea', 'site'],
  'skh-m15x': [36.64, 127.43, 'South Korea', 'city'],
  'skh-yongin': [37.16, 127.31, 'South Korea', 'city'],
  'skh-indiana': [40.43, -86.91, 'United States', 'city'],
  'micron-id1': [43.53, -116.15, 'United States', 'site'],
  'micron-ny': [43.19, -76.12, 'United States', 'city'],
  'micron-hiroshima': [34.39, 132.74, 'Japan', 'city'],
  'micron-sg': [1.43, 103.77, 'Singapore', 'city'],
  'micron-sanand': [22.99, 72.38, 'India', 'city'],
  'intel-f52': [33.25, -111.88, 'United States', 'site'],
  'intel-ohio': [40.09, -82.75, 'United States', 'city'],
  'intel-magdeburg': [52.1, 11.58, 'Germany', 'city'],
  rapidus: [42.78, 141.69, 'Japan', 'city'],
  'tata-dholera': [22.25, 72.19, 'India', 'city'],
  'ti-sm1': [33.69, -96.6, 'United States', 'city'],
  'gf-malta': [42.97, -73.76, 'United States', 'site'],
  'huahong-f9': [31.49, 120.31, 'China', 'city'],
  'umc-sg': [1.38, 103.93, 'Singapore', 'city'],
  vsmc: [1.37, 103.95, 'Singapore', 'city'],
  'kioxia-k2': [39.28, 141.1, 'Japan', 'city'],
};

export interface MappedFab extends Fab {
  lat: number;
  lng: number;
  country: string;
  precision: Precision;
  logos: string[];
}

export const mappedFabs: MappedFab[] = fabs.map((f) => {
  const loc = locations[f.id];
  if (!loc) throw new Error(`World Fab Tracker: no coordinates for fab "${f.id}" in src/data/fabs`);
  const [lat, lng, country, precision] = loc;
  return { ...f, lat, lng, country, precision, logos: logosFor(f.company).map((l) => l.url) };
});

export { meta };
