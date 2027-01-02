/**
 * Lê as saídas dos modelos de descarte (descarte.onnx) e de pichação (pichacao.onnx): a chance, de 0 a 1, em mapas de
 * 256 x 256. Descarte: 0 entulho, 1 lixo, 2 galhos, 3 material de obra, 4 mato, 5 planta que não é problema. Os dois
 * últimos e o material existem para não serem confundidos com os outros: nunca viram registro.
 * O mesmo cálculo está em Descarte.kt, no app Android: mudou aqui, mude lá.
 */
import { G, caixaDe, mapaDe, pedacos } from '/js/pintura.js';

const GG = G * G;
const MINIMO = 0.01 * GG; // mancha menor que 1% da foto fica para quando estiver mais perto
const CORTE = 0.6, CERTEZA = 0.7, CORTE_FRACO = 0.5, MINIMO_FRACO = 0.005 * GG; // entulho e lixo: a chance de cada ponto e a média da mancha
const GALHOS = 0.7, GALHOS_CERTEZA = 0.88, MATO = 0.6;
const MATO_VERDE = 0.06; // folha seca, sarjeta escura e chão tremido davam 0,05 ou menos; o mato, 0,08 ou mais
const QUASE = 0.64; // galhos e mato: nunca basta uma foto só, espera a segunda
const FAIXA_MINIMA = 0.03, FAIXA_COBERTA = 0.3; // "entulho" em cima da faixa de pedestre: o modelo se confundiu
const PICHADO = 0.8, PICHADO_AREA = 0.005, PICHADO_BORDA = 0.5, PRESO = 0.6;
/** Cores de tinta.js: por dentro e na borda. */
export const CORES_DE = { entulho: [5, 6], lixo: [7, 8], poda: [9, 10], pichacao: [11, 12], mato: [13, 14] };

const media = (l, f) => l.reduce((a, i) => a + f(i), 0) / l.length;

/** Parte da borda de baixo da mancha que encosta no chão: a copa da árvore por cima do muro não é mato alto. */
function noChao(l, p) {
  const base = new Int32Array(G).fill(-1);
  for (const i of l) base[i % G] = Math.max(base[i % G], Math.floor(i / G));
  const temPiso = (i) => { for (let c = 8; c < 13; c++) if (p[c * GG + i] > p[7 * GG + i]) return true; return false; };
  let colunas = 0, apoiadas = 0;
  for (let x = 0; x < G; x++) {
    if (base[x] < 0) continue;
    colunas++;
    let apoio = base[x] >= G - 8;
    for (let y = base[x] + 1; y <= Math.min(G - 1, base[x] + 12) && !apoio; y++) apoio = temPiso(y * G + x);
    if (apoio) apoiadas++;
  }
  return apoiadas / colunas;
}

/** Parte da mancha em cima de piso duro (asfalto, paralelepípedo, calçada, meio-fio): mato não nasce ali. */
function pisoDuro(l, p) {
  let n = 0;
  for (const i of l) {
    let piso = 7;
    for (let c = 8; c < 13; c++) if (p[c * GG + i] > p[piso * GG + i]) piso = c;
    if (piso > 7 && piso !== 10) n++; // 7 é nada e 10 é terra
  }
  return n / l.length;
}

const maiorEntre = (d, i, de, ate) => { let m = 0; for (let c = de; c <= ate; c++) m = Math.max(m, d[c * GG + i]); return m; };
/** Entulho, lixo ou os dois: no monte misturado cada nota sozinha fica baixa. */
const sujo = (d, i) => 1 - (1 - d[i]) * (1 - d[GG + i]);

/** Da sujeira que há na mancha, quanto é entulho: de 0 (só lixo) a 1 (só entulho). */
export function parteEntulho(l, d) {
  const e = media(l, (i) => d[i]), x = media(l, (i) => d[GG + i]);
  return e / (e + x);
}

/** Quanto cada ponto do mapa puxa para o verde. `cores`: o quadrado que os modelos leem, 2G x 2G, de 0 a 1, uma cor depois da outra. */
export function verdeDe(cores) {
  const L = 2 * G, cor = (c, j) => cores[c * L * L + j] + cores[c * L * L + j + 1] + cores[c * L * L + j + L] + cores[c * L * L + j + L + 1];
  return (i) => {
    const j = 2 * Math.floor(i / G) * L + 2 * (i % G), r = cor(0, j), v = cor(1, j), a = cor(2, j);
    return (2 * v - r - a) / (r + v + a + 4 / 255);
  };
}

/** Manchas de entulho ou lixo. Nenhuma se elas cobrem a faixa de pedestre: aí o modelo se confundiu. */
function sujeira(d, p, corte, minimo) {
  let faixa = 0, coberta = 0;
  for (let i = 0; i < GG; i++) if (p[13 * GG + i] > 0) { faixa++; if (sujo(d, i) >= CORTE) coberta++; }
  if (faixa > FAIXA_MINIMA * GG && coberta >= FAIXA_COBERTA * faixa) return [];
  return pedacos((i) => sujo(d, i) >= corte && sujo(d, i) >= maiorEntre(d, i, 2, 5), minimo);
}

/** Manchas de entulho, lixo, galhos e mato: [{ tipo, conf, caixa, l }], da maior para a menor. `d`: descarte; `p`: pintura; `verde`: verdeDe. */
export function lerDescarte(d, p, verde) {
  const s = [];
  for (const l of sujeira(d, p, CORTE, MINIMO)) {
    const conf = media(l, (i) => sujo(d, i));
    if (conf >= CERTEZA) s.push({ tipo: parteEntulho(l, d) >= 0.5 ? 'entulho' : 'lixo', conf, l });
  }
  for (const [tipo, c, corte, certeza] of [['poda', 2, GALHOS, GALHOS_CERTEZA], ['mato', 4, MATO, 0]]) {
    for (const l of pedacos((i) => d[c * GG + i] >= corte && d[c * GG + i] >= maiorEntre(d, i, 0, 5), MINIMO)) {
      const conf = media(l, (i) => d[c * GG + i]);
      if (conf >= certeza && (tipo !== 'mato' || (noChao(l, p) >= 0.5 && pisoDuro(l, p) <= 0.5 && (!verde || media(l, verde) >= MATO_VERDE)))) s.push({ tipo, conf: Math.min(QUASE, conf), l });
    }
  }
  return s.sort((a, b) => b.l.length - a.l.length).map((o) => ({ ...o, caixa: caixaDe(o.l) }));
}

/**
 * A cena inteira (cena.onnx) disse lixo ou entulho e lerDescarte não achou: vale se houver ao menos um sinal fraco aqui.
 * Sem isso, areia de obra e calçada quebrada viravam entulho.
 */
export function confirmarCena(d, p, tipo, conf) {
  return sujeira(d, p, CORTE_FRACO, MINIMO_FRACO).sort((a, b) => b.length - a.length).map((l) => ({ tipo, conf, l, caixa: caixaDe(l) }));
}

/** Um achado por tipo, com o desenho de todas as manchas dele. */
export function juntarManchas(manchas) {
  return [...new Set(manchas.map((o) => o.tipo))].map((tipo) => {
    const m = manchas.filter((o) => o.tipo === tipo);
    return { tipo, conf: Math.max(...m.map((o) => o.conf)), caixas: m.map((o) => o.caixa), mapa: mapaDe(m.map((o) => o.l), ...CORES_DE[tipo]) };
  });
}

/**
 * Foto em pé: a pichação é procurada no quadrado de cima e no de baixo. Aqui os dois viram um mapa da foto inteira.
 * `k`: quanto da altura da foto cada quadrado ocupa.
 */
export function juntarQuadrados(cima, baixo, k) {
  const r = new Float32Array(GG);
  for (let y = 0; y < G; y++) {
    const f = (y + 0.5) / G, a = f < k ? Math.floor((f / k) * G) : -1, b = f >= 1 - k ? Math.min(G - 1, Math.floor(((f - 1 + k) / k) * G)) : -1;
    for (let x = 0; x < G; x++) r[y * G + x] = Math.max(a >= 0 ? cima[a * G + x] : 0, b >= 0 ? baixo[b * G + x] : 0);
  }
  return r;
}

/** Há algo parecido com pichação: só então vale procurar placas, pessoas, bicicletas e motos. `k`: ver juntarQuadrados. */
export function talvezPichacao(q, k = 1) {
  let n = 0;
  for (let i = 0; i < GG; i++) if (q[i] >= PICHADO) n++;
  return n >= PICHADO_AREA * k * GG;
}

/**
 * Pichação e grafite, ou nulo. `proibidas`: caixas [x, y, largura, altura], em fração do mapa, de placa de trânsito,
 * pessoa, bicicleta e moto: o desenho da placa e a tatuagem não são pichação.
 */
export function lerPichacao(q, proibidas, k = 1) {
  const r = q.slice(), dentro = (i) => {
    const x = ((i % G) + 0.5) / G, y = (Math.floor(i / G) + 0.5) / G;
    return proibidas.some(([a, b, l, h]) => x >= a - 0.04 * l && x <= a + 1.04 * l && y >= b - 0.04 * h && y <= b + 1.04 * h);
  };
  if (proibidas.length) for (const l of pedacos((i) => q[i] > 0.4, 1)) if (l.filter(dentro).length >= PRESO * l.length) for (const i of l) r[i] = 0;
  if (!talvezPichacao(r, k)) return null;
  const l = pedacos((i) => r[i] > PICHADO_BORDA, 0.003 * k * GG).filter((m) => m.some((i) => r[i] >= PICHADO)).sort((a, b) => b.length - a.length);
  if (!l.length) return null;
  return { tipo: 'pichacao', conf: Math.max(...l.map((m) => media(m, (i) => r[i]))), caixas: l.map(caixaDe), mapa: mapaDe(l, ...CORES_DE.pichacao) };
}
