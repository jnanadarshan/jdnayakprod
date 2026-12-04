import {
  Map as GlMap,
  NavigationControl,
  Marker,
  LngLatBounds,
  setWorkerUrl,
  type GeoJSONSource,
  type ExpressionSpecification,
  type MapGeoJSONFeature,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MappedFab } from '~/data/fabs';
import { unscramble } from '~/utils/scramble';

setWorkerUrl(workerUrl);

// Status colours. Keep in step with the .fm-dot rules in fab-map.css.
const COLORS: Record<string, string> = {
  Operating: '#16a34a',
  Ramping: '#06b6d4',
  Pilot: '#8b5cf6',
  Construction: '#f59e0b',
  Planned: '#2563eb',
  Delayed: '#ef4444',
  Cancelled: '#8a8a8a',
};
// Clusters wear the app primary (apps.css --app-primary), with a soft halo ring.
const primary = () => (dark() ? '#3d8bff' : '#0161ef');
const X_ICON =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
const LIST_LIMIT = 12;
const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends HTMLElement = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = cls;
  return node;
};

// Automated browsers get an empty map. A light deterrent only: it can be spoofed.
const fabs = navigator.webdriver ? [] : unscramble<MappedFab[]>($('#fm-data').dataset.p!);
$('#fm-data').remove();
const search = $<HTMLInputElement>('#fm-q');
const selects = $$<HTMLSelectElement>('[data-filter]');
const chips = $$<HTMLButtonElement>('[data-status]');
const card = $('#fm-card');
const dark = () => document.documentElement.classList.contains('dark');
const mobile = matchMedia('(max-width: 720px)');
let shown = fabs;
let selected: string | undefined;

// Company marks, or nothing when the logo repository has none.
function logoRow(urls: string[]) {
  const row = el('span', '', 'co-logos');
  row.ariaHidden = 'true';
  row.append(...urls.map((src) => Object.assign(el('img'), { src, alt: '', width: 44, height: 22 })));
  return row;
}

/* ---------------------------------------------------------------- map */

const map = new GlMap({
  container: 'map',
  style: dark() ? STYLES.dark : STYLES.light,
  center: [40, 25],
  zoom: 1.4,
  attributionControl: { compact: true },
});
map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

const geojson = () => ({
  type: 'FeatureCollection' as const,
  features: shown.map((f) => ({
    type: 'Feature' as const,
    properties: { id: f.id, status: f.status, company: f.company },
    geometry: { type: 'Point' as const, coordinates: [f.lng, f.lat] },
  })),
});

const byStatus = [
  'match',
  ['get', 'status'],
  ...Object.entries(COLORS).flat(),
  COLORS.Cancelled,
] as unknown as ExpressionSpecification;

// Re-run after every style change, which drops custom sources and layers.
function addLayers() {
  if (map.getSource('fabs')) return;
  map.addSource('fabs', { type: 'geojson', data: geojson(), cluster: true, clusterRadius: 40, clusterMaxZoom: 9 });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'fabs',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': primary(),
      'circle-radius': ['step', ['get', 'point_count'], 15, 5, 19, 20, 25],
      'circle-stroke-width': 5,
      'circle-stroke-color': primary(),
      'circle-stroke-opacity': 0.25,
    },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'fabs',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12 },
    paint: { 'text-color': '#ffffff' },
  });
  map.addLayer({
    id: 'points',
    type: 'circle',
    source: 'fabs',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': byStatus,
      'circle-radius': 8,
      'circle-stroke-width': 2.5,
      'circle-stroke-color': dark() ? '#0c1130' : '#ffffff',
    },
  });
}
// Repaint the stock basemap in the app's cool slate / navy tones. Runs before our layers are added.
function tintBasemap() {
  const tone = dark()
    ? { land: '#0e1436', ice: '#161d45', water: '#050922', text: '#8d97b5', halo: '#050922' }
    : { land: '#f3f6fb', ice: '#ffffff', water: '#cfdcef', text: '#4a5568', halo: '#ffffff' };
  for (const layer of map.getStyle().layers) {
    if (layer.id === 'background') map.setPaintProperty(layer.id, 'background-color', tone.land);
    else if (layer.type === 'fill' && layer.id.startsWith('water'))
      map.setPaintProperty(layer.id, 'fill-color', tone.water);
    else if (layer.type === 'fill' && /ice|glacier/.test(layer.id))
      map.setPaintProperty(layer.id, 'fill-color', tone.ice);
    else if (layer.type === 'symbol') {
      map.setPaintProperty(layer.id, 'text-color', tone.text);
      map.setPaintProperty(layer.id, 'text-halo-color', tone.halo);
    }
  }
}
map.on('style.load', () => {
  if (map.getSource('fabs')) return;
  clearCompanyPills();
  tintBasemap();
  addLayers();
});

map.on('click', 'points', (e) => select(String(e.features![0].properties.id)));
map.on('click', 'clusters', async (e) => {
  const feature = e.features![0];
  const source = map.getSource('fabs') as GeoJSONSource;
  const zoom = await source.getClusterExpansionZoom(feature.properties.cluster_id);
  const center = (feature.geometry as unknown as { coordinates: [number, number] }).coordinates;
  map.easeTo({ center, zoom });
});
for (const layer of ['points', 'clusters']) {
  map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
  map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
}

/* ---------------------------------------------------------------- company logos around clusters */

// Each cluster count is ringed by pills carrying the logos of the companies inside it (most sites
// first). Pills fan out in an arc from the upper right; when the first ring is full or blocked they
// move to an outer ring and a leader line ties them back to the cluster. Placement avoids every
// other cluster, point and pill on screen; whatever cannot fit collapses into a "+N" pill.
// Clicking a pill filters to that company.

const PILL_H = 24;
const LOGO_W = 50;
const RING_GAP = 34; // distance between rings, edge to edge
const FIRST_GAP = 7; // cluster edge to first ring
const RINGS = 3;
const logoOf = new Map<string, string | undefined>();
for (const f of fabs) if (!logoOf.get(f.company)) logoOf.set(f.company, f.logos[0]);

// Logo pills are sized to each mark's aspect ratio (read from the SVG's viewBox) so wide wordmarks
// like GlobalFoundries stay legible. Until a ratio is known the pill uses LOGO_W.
const LOGO_IMG_H = 14;
const logoAspect = new Map<string, number>();
async function readAspect(url: string) {
  try {
    const svg = (await (await fetch(url)).text()).match(/<svg[^>]*>/)?.[0] ?? '';
    const box = svg
      .match(/viewBox="([^"]+)"/)?.[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const w = box ? box[2] : parseFloat(svg.match(/\bwidth="([\d.]+)/)?.[1] ?? '');
    const h = box ? box[3] : parseFloat(svg.match(/\bheight="([\d.]+)/)?.[1] ?? '');
    if (w > 0 && h > 0) logoAspect.set(url, w / h);
  } catch {
    /* keep the default width */
  }
}
const logoWidth = (url: string) => {
  const aspect = logoAspect.get(url);
  return aspect ? Math.round(Math.min(84, Math.max(28, LOGO_IMG_H * aspect)) + 10) : LOGO_W;
};

const pillMarkers = new Map<number, Marker>();
const leafCache = new Map<number, string[]>();
let pillKey = '';
let dataGen = 0;
let pillRun = 0;
let lastIds = new Set<number>();
const clusterRadius = (n: number) => (n < 5 ? 15 : n < 20 ? 19 : 25);
const measure = document.createElement('canvas').getContext('2d')!;

function clearCompanyPills() {
  for (const m of pillMarkers.values()) m.remove();
  pillMarkers.clear();
  leafCache.clear();
  lastIds = new Set();
  pillKey = '';
  pillRun++;
  dataGen++;
}

function filterCompany(name: string) {
  const s = selects.find((x) => x.dataset.filter === 'company');
  if (!s) return;
  s.value = name;
  selected = undefined;
  apply();
}

const textWidth = (text: string) => {
  measure.font = `600 11px ${getComputedStyle(document.body).fontFamily}`;
  return Math.min(170, Math.ceil(measure.measureText(text).width) + 26);
};

type Box = { l: number; t: number; r: number; b: number };
const hits = (a: Box, list: Box[]) =>
  list.some((k) => a.l < k.r + 3 && a.r > k.l - 3 && a.t < k.b + 3 && a.b > k.t - 3);
const square = (x: number, y: number, r: number): Box => ({ l: x - r, t: y - r, r: x + r, b: y + r });

// Angles (degrees, screen space) tried on each ring: an arc that grows both ways from the upper right.
function ringAngles(ring: number) {
  const step = ring === 0 ? 24 : 16;
  const out = [-50];
  for (let d = step; d <= 180; d += step) out.push(-50 + d, -50 - d);
  return out;
}

type Pt = { x: number; y: number };
const EDGE = 8;

// Find a free spot for a w×h pill around centre c, outside a circle of radius r. A spot must stay on
// screen, clear of the floating panels, and closer to its own cluster than to any other cluster.
function placePill(c: Pt, r: number, w: number, h: number, taken: Box[], others: Pt[]) {
  for (let ring = 0; ring < RINGS; ring++) {
    const dist = r + FIRST_GAP + ring * RING_GAP;
    for (const deg of ringAngles(ring)) {
      const a = (deg * Math.PI) / 180;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      // Push the pill out until its nearest edge sits `dist` from the centre along the ray.
      const half = Math.min(ux ? w / 2 / Math.abs(ux) : Infinity, uy ? h / 2 / Math.abs(uy) : Infinity);
      const x = c.x + ux * (dist + half);
      const y = c.y + uy * (dist + half);
      const box = { l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 };
      if (box.l < EDGE || box.t < EDGE || box.r > innerWidth - EDGE || box.b > innerHeight - EDGE) continue;
      const own = Math.hypot(x - c.x, y - c.y);
      if (others.some((o) => Math.hypot(x - o.x, y - o.y) < own)) continue;
      if (!hits(box, taken)) return { x, y, box, ring, ux, uy, dist };
    }
  }
  return undefined;
}

function pillNode(name: string, w: number) {
  const logo = logoOf.get(name);
  const pill = el('button', logo ? '' : name, logo ? 'fm-co-pill fm-co-logo' : 'fm-co-pill');
  pill.type = 'button';
  pill.title = `${name}: show only this company`;
  pill.ariaLabel = `Show only ${name}`;
  pill.style.width = `${w}px`;
  if (logo)
    pill.append(Object.assign(el('img'), { src: logo, alt: '', width: w - 10, height: LOGO_IMG_H, draggable: false }));
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    filterCompany(name);
  });
  return pill;
}

async function companyNames(source: GeoJSONSource, id: number, count: number) {
  const cached = leafCache.get(id);
  if (cached) return cached;
  const tally = new Map<string, number>();
  for (const leaf of await source.getClusterLeaves(id, count, 0)) {
    const name = String(leaf.properties?.company ?? '');
    if (name) tally.set(name, (tally.get(name) ?? 0) + 1);
  }
  const names = [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
  leafCache.set(id, names);
  return names;
}

async function renderCompanyPills() {
  const source = map.getSource('fabs') as GeoJSONSource | undefined;
  if (!source || !map.getLayer('clusters')) return;
  const clusters = new Map<number, MapGeoJSONFeature>();
  for (const f of map.queryRenderedFeatures({ layers: ['clusters'] })) clusters.set(f.properties.cluster_id, f);
  const key = [
    dataGen,
    map.getZoom().toFixed(2),
    ...[...clusters].map(([id, f]) => `${id}:${f.properties.point_count}`).sort(),
  ].join('|');
  if (key === pillKey) return;
  pillKey = key;
  const run = ++pillRun;

  let named: { id: number; f: MapGeoJSONFeature; count: number; names: string[] }[];
  try {
    named = await Promise.all(
      [...clusters].map(async ([id, f]) => {
        const count = Number(f.properties.point_count);
        return { id, f, count, names: await companyNames(source, id, count) };
      })
    );
  } catch {
    pillKey = ''; // stale cluster ids from a data swap: retry on the next settle
    return;
  }
  if (run !== pillRun) return;

  for (const m of pillMarkers.values()) m.remove();
  pillMarkers.clear();

  // Every cluster circle and fab point on screen is an obstacle.
  const taken: Box[] = [];
  const centre = (f: MapGeoJSONFeature) => map.project((f.geometry as GeoJSON.Point).coordinates as [number, number]);
  for (const c of named) taken.push(square(centre(c.f).x, centre(c.f).y, clusterRadius(c.count) + 3));
  // Floating header, chips, sidebar and card cover the map.
  for (const node of $$('.fm-panel, .fm-chip')) {
    const b = node.getBoundingClientRect();
    if (b.width && b.height) taken.push({ l: b.left, t: b.top, r: b.right, b: b.bottom });
  }
  const centres = named.map((n) => ({ id: n.id, pt: centre(n.f) }));
  for (const p of map.queryRenderedFeatures({ layers: ['points'] })) {
    const pt = centre(p);
    taken.push(square(pt.x, pt.y, 11));
  }

  const perCluster = mobile.matches ? 4 : 8;
  named.sort((a, b) => b.count - a.count);
  for (const { id, f, count, names } of named) {
    const c = centre(f);
    const r = clusterRadius(count);
    const node = el('div', '', 'fm-burst');
    if (!lastIds.has(id)) node.classList.add('is-new');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'fm-burst-lines');
    svg.setAttribute('aria-hidden', 'true');
    node.append(svg);

    let overflow = 0;
    const place = (label: string, w: number, make: () => HTMLElement) => {
      const others = centres.filter((o) => o.id !== id).map((o) => o.pt);
      const spot = placePill(c, r, w, PILL_H, taken, others);
      if (!spot) return false;
      taken.push(spot.box);
      const pill = make();
      pill.style.left = `${spot.x - c.x - w / 2}px`;
      pill.style.top = `${spot.y - c.y - PILL_H / 2}px`;
      node.append(pill);
      if (spot.ring > 0) {
        // Leader line from the cluster edge to the pill's near edge, with a dot at the location end.
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', String(spot.ux * (r + 1)));
        line.setAttribute('y1', String(spot.uy * (r + 1)));
        line.setAttribute('x2', String(spot.ux * spot.dist));
        line.setAttribute('y2', String(spot.uy * spot.dist));
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', String(spot.ux * spot.dist));
        dot.setAttribute('cy', String(spot.uy * spot.dist));
        dot.setAttribute('r', '2.5');
        svg.append(line, dot);
      }
      return label !== '';
    };

    names.forEach((name, i) => {
      if (i >= perCluster) return overflow++;
      const logo = logoOf.get(name);
      const w = logo ? logoWidth(logo) : textWidth(name);
      if (!place(name, w, () => pillNode(name, w))) overflow++;
    });
    if (overflow) {
      const label = `+${overflow}`;
      const w = textWidth(label) - 6;
      place('', w, () => {
        const more = el('span', label, 'fm-co-pill fm-co-more');
        more.style.width = `${w}px`;
        more.title = names.slice(names.length - overflow).join(', ');
        return more;
      });
    }
    if (node.childElementCount < 2) continue;
    const coords = (f.geometry as GeoJSON.Point).coordinates as [number, number];
    pillMarkers.set(id, new Marker({ element: node, anchor: 'center' }).setLngLat(coords).addTo(map));
  }
  lastIds = new Set(clusters.keys());
}

// 'idle' waits for every basemap tile; 'moveend' and the fabs source loading get pills up sooner.
const refreshPills = () => void renderCompanyPills();
map.on('idle', refreshPills);
map.on('moveend', refreshPills);
map.on('sourcedata', (e) => e.sourceId === 'fabs' && e.isSourceLoaded && refreshPills());
// Panels opening or closing change where pills may go.
const relayoutPills = () => {
  pillKey = '';
  requestAnimationFrame(refreshPills);
};
void Promise.all([...new Set(logoOf.values())].filter((u): u is string => !!u).map(readAspect)).then(relayoutPills);

// Keep fitted points clear of the floating panels.
const padding = () =>
  mobile.matches ? { top: 130, bottom: 90, left: 30, right: 30 } : { top: 130, bottom: 50, left: 390, right: 60 };

// MapLibre will not zoom out past the world filling the viewport's height, so on tall, narrow
// screens a world-wide set cannot fit. Then frame the longitude band holding the most fabs.
function fit() {
  if (!shown.length) return;
  const pad = padding();
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const floorZoom = Math.log2(h / 512);
  const span = ((w - pad.left - pad.right) / (512 * 2 ** floorZoom)) * 360;
  let lngs = shown.map((f) => f.lng);
  const all = new LngLatBounds();
  for (const f of shown) all.extend([f.lng, f.lat]);
  if (all.getEast() - all.getWest() > span) {
    let best = { start: lngs[0], n: 0 };
    for (const start of lngs) {
      const n = lngs.filter((l) => (l - start + 360) % 360 <= span).length;
      if (n > best.n) best = { start, n };
    }
    lngs = lngs.map((l) => best.start + ((l - best.start + 360) % 360));
    const band = new LngLatBounds();
    shown.forEach((f, i) => lngs[i] - best.start <= span && band.extend([lngs[i], f.lat]));
    map.fitBounds(band, { padding: pad, maxZoom: 9 });
    return;
  }
  map.fitBounds(all, { padding: pad, maxZoom: 9 });
}

/* ---------------------------------------------------------------- selection, filters, URL */

function syncUrl() {
  const p = new URLSearchParams();
  if (search.value) p.set('q', search.value);
  for (const s of selects) if (s.value) p.set(s.dataset.filter!, s.value);
  const on = activeStatuses();
  if (on.length) p.set('status', on.join(','));
  if (selected) p.set('fab', selected);
  history.replaceState(null, '', p.size ? `?${p}` : location.pathname);
}

const activeStatuses = () => chips.filter((c) => c.ariaPressed === 'true').map((c) => c.dataset.status!);

function select(id: string | undefined) {
  const f = fabs.find((x) => x.id === id);
  selected = f?.id;
  card.hidden = !f;
  relayoutPills();
  for (const b of $$('#fm-list button')) b.ariaCurrent = String(b.dataset.id === selected);
  syncUrl();
  if (!f) return;

  const close = el('button', '', 'app-icon-btn fm-close');
  close.type = 'button';
  close.innerHTML = X_ICON;
  close.ariaLabel = 'Close details';
  close.onclick = () => select(undefined);
  const rows = el('dl');
  const details: [string, string | undefined][] = [
    ['Status', f.status],
    ['Type', f.kind],
    ['Technology', f.node],
    ['First output', f.start],
    ['Investment', f.investment],
    ['Country', f.country],
    ['Location', f.precision === 'site' ? 'Approximate site' : 'City level'],
  ];
  for (const [k, v] of details) if (v) rows.append(el('dt', k), el('dd', v));
  card.replaceChildren(close, logoRow(f.logos), el('h2', f.company), el('p', f.site), rows);

  if (mobile.matches) setCollapsed(true);
  // On mobile the card covers the lower half, so keep the fab above it.
  const pad = mobile.matches ? { ...padding(), bottom: card.offsetHeight + 120 } : padding();
  map.flyTo({ center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 12), padding: pad });
}

function apply({ refit = true } = {}) {
  const q = search.value.trim().toLowerCase();
  const on = activeStatuses();
  shown = fabs.filter(
    (f) =>
      (!q || `${f.company} ${f.site} ${f.country} ${f.node} ${f.kind}`.toLowerCase().includes(q)) &&
      (!on.length || on.includes(f.status)) &&
      selects.every((s) => !s.value || f[s.dataset.filter as 'company' | 'kind' | 'country'] === s.value)
  );

  $('#fm-count').textContent = String(shown.length);
  $('#fm-list').replaceChildren(
    ...shown.slice(0, LIST_LIMIT).map((f) => {
      const button = el('button');
      button.type = 'button';
      button.dataset.id = f.id;
      const dot = el('i', '', 'fm-dot');
      dot.dataset.s = f.status;
      const text = el('span');
      text.append(el('b', f.company), el('small', f.site));
      text.style.flex = '1';
      button.append(dot, text, logoRow(f.logos));
      button.onclick = () => select(f.id);
      const li = el('li');
      li.append(button);
      return li;
    })
  );
  if (shown.length > LIST_LIMIT) $('#fm-list').append(el('li', 'Search or filter to narrow the list.', 'fm-empty'));
  if (!shown.length) $('#fm-list').append(el('li', 'No fabs match these filters.', 'fm-empty'));

  clearCompanyPills();
  (map.getSource('fabs') as GeoJSONSource | undefined)?.setData(geojson());
  select(shown.some((f) => f.id === selected) ? selected : undefined);
  if (refit && !selected) fit();
}

function setCollapsed(collapsed: boolean) {
  $('#fm-side').classList.toggle('collapsed', collapsed);
  $('#fm-collapse').ariaExpanded = String(!collapsed);
  relayoutPills();
}

/* ---------------------------------------------------------------- wiring */

search.addEventListener('input', () => {
  selected = undefined;
  if (search.value) setCollapsed(false);
  apply();
});
for (const s of selects)
  s.addEventListener('change', () => {
    selected = undefined;
    apply();
  });
for (const c of chips)
  c.addEventListener('click', () => {
    c.ariaPressed = String(c.ariaPressed !== 'true');
    apply();
  });
$('#fm-reset').addEventListener('click', () => {
  search.value = '';
  for (const s of selects) s.value = '';
  for (const c of chips) c.ariaPressed = 'false';
  selected = undefined;
  apply();
});
$('#fm-collapse').addEventListener('click', () => setCollapsed($('#fm-collapse').ariaExpanded === 'true'));
document.addEventListener('keydown', (e) => e.key === 'Escape' && select(undefined));

$('#fm-theme').addEventListener('click', () => {
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.theme = isDark ? 'dark' : 'light';
  } catch {
    /* storage unavailable: theme still applies for this page */
  }
  map.setStyle(isDark ? STYLES.dark : STYLES.light, { diff: false });
});

// Deter casual copying of results and details. The search box stays editable.
for (const type of ['copy', 'cut', 'contextmenu', 'dragstart'])
  for (const area of ['#fm-list', '#fm-card']) $(area).addEventListener(type, (e) => e.preventDefault());

for (const s of selects) {
  const key = s.dataset.filter as 'company' | 'kind' | 'country';
  for (const value of [...new Set(fabs.map((f) => f[key]))].sort()) s.append(new Option(value));
}

// Restore state from a shared link.
const params = new URLSearchParams(location.search);
search.value = params.get('q') ?? '';
for (const s of selects) {
  s.value = params.get(s.dataset.filter!) ?? '';
  if (s.selectedIndex < 0) s.value = '';
}
for (const c of chips) c.ariaPressed = String((params.get('status') ?? '').split(',').includes(c.dataset.status!));
const initial = params.get('fab') ?? undefined;
if (mobile.matches) setCollapsed(true);
apply({ refit: false });
map.once('load', () => (initial ? select(initial) : fit()));
