/** Deixa o app abrir e mapear sem internet depois do primeiro uso.
 *  Arquivos do app: busca na rede e, sem rede, usa a cópia.
 *  Arquivos grandes (IA, mapa, endereços, fontes): usa a cópia primeiro.
 *  Ao trocar um arquivo grande, aumente o número em PESADOS. */
const APP = 'rua-app-6', PESADOS = 'rua-pesados-12';
const CASCA = [
  '/', '/index.html', '/manifest.webmanifest', '/css/app.css',
  '/js/app.js', '/js/util.js', '/js/ui.js', '/js/banco.js', '/js/enderecos.js', '/js/ia.js', '/js/ia-worker.js',
  '/js/instalacao.js', '/js/offline.js', '/js/borrar.js', '/js/exportar.js', '/js/leituras.js', '/js/historico.js', '/js/telas/solicitacoes.js', '/js/mapa.js', '/js/ocorrencias.js', '/js/orgaos.js', '/js/posicao.js', '/js/tinta.js', '/js/dano.js', '/js/pintura.js', '/js/descarte.js', '/js/faixa-inteira.js', '/js/faixa-worker.js',
  '/js/telas/inicio.js', '/js/telas/captura.js', '/js/telas/revisao.js', '/js/telas/documento.js',
  '/icones/icone.svg', '/icones/icone-192.png', '/icones/rua.svg',
];
const FONTES = ['400', '500', '600'].map((p) => `/fontes/barlow-latin-${p}-normal.woff2`)
  .concat(['600', '700'].map((p) => `/fontes/barlow-semi-condensed-latin-${p}-normal.woff2`));
const GRANDE = /^\/(modelos|vendor|dados|fontes)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(APP).then((c) => c.addAll(CASCA)),
    caches.open(PESADOS).then((c) => c.addAll([...FONTES, '/dados/rodovias.json'])),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n !== APP && n !== PESADOS).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function copiaPrimeiro(pedido) {
  const loja = await caches.open(PESADOS);
  const guardado = await loja.match(pedido);
  if (guardado) return guardado;
  const r = await fetch(pedido);
  if (r.ok) loja.put(pedido, r.clone()).catch(() => {});
  return r;
}

async function redePrimeiro(pedido) {
  const loja = await caches.open(APP);
  try {
    const r = await fetch(pedido);
    if (r.ok) loja.put(pedido, r.clone()).catch(() => {});
    return r;
  } catch (e) {
    const guardado = await loja.match(pedido, { ignoreSearch: true })
      || (pedido.mode === 'navigate' ? await loja.match('/') : null);
    if (guardado) return guardado;
    throw e;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/gerar') return;
  e.respondWith(GRANDE.test(url.pathname) ? copiaPrimeiro(e.request) : redePrimeiro(e.request));
});
