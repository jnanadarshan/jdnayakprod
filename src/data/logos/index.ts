/**
 * Snapshot of dist/index.json from github.com/jnanadarshan/tech-logos.
 * To update: copy the new dist/index.json here and set `commit` to that repo's pushed commit.
 */
import index from './index.json';

export const repoUrl = 'https://github.com/jnanadarshan/tech-logos';
const commit = '1f5074a0242a35eb2ced413df9658571ac1651ed';
const cdn = 'https://cdn.jsdelivr.net/gh/jnanadarshan/tech-logos';

/** Pin file URLs to the commit: the version tag named in the index is not necessarily pushed. */
const pin = (url: string) => url.replace(`${cdn}@${index.version}/`, `${cdn}@${commit}/`);

export const indexUrl = `${cdn}@${commit}/dist/index.json`;

export const categoryLabels: Record<string, string> = {
  fabless: 'Fabless',
  ip: 'IP',
  idm: 'IDM',
  memory: 'Memory',
  foundry: 'Foundry',
  equipment: 'Equipment',
  eda: 'EDA',
  materials: 'Materials',
  osat: 'OSAT',
};

export const logos = index.logos
  .map((l) => ({ ...l, url: pin(l.variants.color) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Company names and ids used by the fab and WFE data that differ from the logo ids. */
const aliases: Record<string, string[]> = {
  amat: ['applied-materials'],
  lam: ['lam-research'],
  tel: ['tokyo-electron'],
  onto: ['onto-innovation'],
  'tata electronics (psmc tech)': ['tata-electronics'],
  asmi: ['asm'],
  'jasm (tsmc)': ['tsmc'],
  'esmc (tsmc jv)': ['tsmc'],
  'kioxia / sandisk': ['kioxia', 'sandisk'],
};

const byKey = new Map(logos.flatMap((l) => [l.id, l.name.toLowerCase()].map((key) => [key, l] as const)));

/** Logos for a company name or id. Empty when the repository has none. */
export const logosFor = (company: string) => {
  const key = company.toLowerCase();
  return (aliases[key] ?? [key]).flatMap((k) => byKey.get(k) ?? []);
};
