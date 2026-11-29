import {
  Map as GlMap,
  NavigationControl,
  LngLatBounds,
  setWorkerUrl,
  type GeoJSONSource,
  type ExpressionSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { MappedFab } from '~/data/fabs';
import { unscramble } from '~/utils/scramble';

setWorkerUrl(workerUrl);

// Status is the only colour on the page. Keep in step with the .fm-dot rules in fab-map.css.
const COLORS: Record<string, string> = {
  Operating: '#16a34a',
  Ramping: '#06b6d4',
  Pilot: '#8b5cf6',
  Construction: '#f59e0b',
  Planned: '#2563eb',
  Delayed: '#ef4444',
  Cancelled: '#8a8a8a',
};
const shade = (t: number) => {
  const v = Math.round(255 * (dark() ? 1 - t : t));
  return `rgb(${v},${v},${v})`;
};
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
    properties: { id: f.id, status: f.status },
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
      'circle-color': shade(0),
      'circle-radius': ['step', ['get', 'point_count'], 15, 5, 19, 20, 25],
      'circle-stroke-width': 3,
      'circle-stroke-color': shade(0.6),
    },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'fabs',
    filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12 },
    paint: { 'text-color': shade(1) },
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
      'circle-stroke-color': '#ffffff',
    },
  });
}
// Repaint the stock basemap in neutral greys. Runs before our layers are added.
function greyBasemap() {
  const tone = dark()
    ? { land: '#262626', water: '#0b0b0b', text: '#c4c4c4', halo: '#111111' }
    : { land: '#f4f4f4', water: '#d4d4d4', text: '#4a4a4a', halo: '#ffffff' };
  for (const layer of map.getStyle().layers) {
    if (layer.id === 'background') map.setPaintProperty(layer.id, 'background-color', tone.land);
    else if (layer.type === 'fill' && layer.id.startsWith('water'))
      map.setPaintProperty(layer.id, 'fill-color', tone.water);
    else if (layer.type === 'symbol') {
      map.setPaintProperty(layer.id, 'text-color', tone.text);
      map.setPaintProperty(layer.id, 'text-halo-color', tone.halo);
    }
  }
}
map.on('style.load', () => {
  if (map.getSource('fabs')) return;
  greyBasemap();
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

// Keep fitted points clear of the floating panels.
const padding = () =>
  mobile.matches ? { top: 130, bottom: 90, left: 30, right: 30 } : { top: 110, bottom: 50, left: 370, right: 60 };

function fit() {
  if (!shown.length) return;
  const bounds = new LngLatBounds();
  for (const f of shown) bounds.extend([f.lng, f.lat]);
  map.fitBounds(bounds, { padding: padding(), maxZoom: 9 });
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
  for (const b of $$('#fm-list button')) b.ariaCurrent = String(b.dataset.id === selected);
  syncUrl();
  if (!f) return;

  const close = el('button', '✕', 'fm-close');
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
  map.flyTo({ center: [f.lng, f.lat], zoom: Math.max(map.getZoom(), 12), padding: padding() });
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

  (map.getSource('fabs') as GeoJSONSource | undefined)?.setData(geojson());
  select(shown.some((f) => f.id === selected) ? selected : undefined);
  if (refit && !selected) fit();
}

function setCollapsed(collapsed: boolean) {
  $('#fm-side').classList.toggle('collapsed', collapsed);
  $('#fm-collapse').ariaExpanded = String(!collapsed);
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
    selected = undefined;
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
