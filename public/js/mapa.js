/** Mapa do percurso (MapLibre + OpenFreeMap). Sem internet, mostra só o desenho. */
import { el } from '/js/util.js';

const ESTILO = 'https://tiles.openfreemap.org/styles/positron';
const LISO = { version: 8, sources: {}, layers: [{ id: 'fundo', type: 'background', paint: { 'background-color': '#e4ecf8' } }] };
const JOAO_PESSOA = [-34.8641, -7.1195];
let lib = null;

async function carregar() {
  if (!lib) {
    document.head.append(el('link', { rel: 'stylesheet', href: '/vendor/maplibre/maplibre-gl.css' }));
    lib = await import('/vendor/maplibre/maplibre-gl.mjs');
    lib.setWorkerUrl('/vendor/maplibre/maplibre-gl-worker.mjs');
  }
  return lib;
}

async function estilo() {
  try {
    const r = await fetch(ESTILO, { signal: AbortSignal.timeout(6000) });
    if (r.ok) return await r.json();
  } catch (_) { /* sem internet */ }
  return LISO;
}

/**
 * percursos: listas de [lon, lat]. pontos: [{lat, lon, rotulo, nome, aoArrastar}].
 * Devolve uma função que desfaz o mapa.
 */
export function criarMapa(div, { percursos = [], pontos = [] }) {
  let mapa = null, morto = false;
  (async () => {
    const [maplibre, base] = await Promise.all([carregar(), estilo()]);
    if (morto) return;
    const todos = [...percursos.flat(), ...pontos.map((p) => [p.lon, p.lat])];
    const limites = todos.reduce((l, c) => l.extend(c), new maplibre.LngLatBounds());
    mapa = new maplibre.Map({
      container: div, style: base, attributionControl: { compact: true },
      ...(todos.length ? { bounds: limites, fitBoundsOptions: { padding: 50, maxZoom: 17 } } : { center: JOAO_PESSOA, zoom: 11 }),
    });
    mapa.on('load', () => {
      mapa.addSource('percurso', {
        type: 'geojson',
        data: { type: 'Feature', geometry: { type: 'MultiLineString', coordinates: percursos.filter((p) => p.length > 1) }, properties: {} },
      });
      mapa.addLayer({ id: 'percurso', type: 'line', source: 'percurso', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1546d6', 'line-width': 5 } });
    });
    for (const p of pontos) {
      const marca = el('div', { class: p.rotulo ? 'pino' : 'pino ponto', title: p.nome || '' }, String(p.rotulo || ''));
      const m = new maplibre.Marker({ element: marca, draggable: !!p.aoArrastar }).setLngLat([p.lon, p.lat]).addTo(mapa);
      if (p.aoArrastar) m.on('dragend', () => { const c = m.getLngLat(); p.aoArrastar(c.lat, c.lng); });
    }
  })().catch((e) => {
    console.warn('mapa indisponível:', e);
    div.replaceChildren(el('p', { class: 'centro suave', style: 'padding: 100px 20px' }, 'Mapa indisponível neste aparelho.'));
  });
  return () => { morto = true; mapa?.remove(); };
}
