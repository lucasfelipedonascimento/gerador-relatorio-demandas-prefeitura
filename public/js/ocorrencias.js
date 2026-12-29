import { metros } from '/js/util.js';

/** Agrupa os problemas registrados por dia e por bairro. */
export const SEM_BAIRRO = 'Sem bairro';

export function diaDe(t) {
  const d = new Date(t), n = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`;
}
export const textoDia = (dia) => dia.split('-').reverse().join('/');
export const bairroDe = (o) => o.endereco?.bairro || SEM_BAIRRO;

export function agrupar(lista, chave) {
  const grupos = new Map();
  for (const item of lista) {
    const k = chave(item);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(item);
  }
  return grupos;
}

export const RAIO_MESMO_LOCAL = 20; // m: o mesmo tipo de problema nesse raio é o mesmo problema

/**
 * Preenche `antes` com a data do primeiro registro do mesmo problema em um dia anterior.
 * Registro desmarcado não conta: foi alarme falso.
 */
export function marcarAnteriores(todas) {
  const vistos = [];
  for (const o of [...todas].sort((a, b) => a.t - b.t)) {
    o.antes = null;
    if (o.lat === null) continue;
    const primeiro = vistos.find((v) => v.tipo === o.tipo && diaDe(v.t) < diaDe(o.t)
      && metros(v.lat, v.lon, o.lat, o.lon) < RAIO_MESMO_LOCAL);
    if (primeiro) o.antes = primeiro.t;
    if (o.incluir) vistos.push(o);
  }
  return todas;
}

/** Junta os registros da mesma rua, na ordem em que cada rua aparece. */
export function porRua(itens) {
  const chave = (o) => `${o.endereco?.rua || ''}|${o.endereco?.bairro || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return [...agrupar(itens, chave).values()];
}

/** Menor distância, em metros, entre um problema de uma rua e um da outra. */
function distancia(a, b) {
  let menor = Infinity;
  for (const p of a) for (const q of b) {
    if (p.lat !== null && q.lat !== null) menor = Math.min(menor, metros(p.lat, p.lon, q.lat, q.lon));
  }
  return menor;
}

/**
 * Ruas em duplas de vizinhas, para documentos com no máximo 2 ruas cada.
 * Começa pela rua mais isolada, para ela não sobrar com um par distante.
 */
export function duplasDeRuas(itens) {
  const todas = porRua(itens), temLocal = (rua) => rua.some((o) => o.lat !== null);
  const restam = todas.filter(temLocal), semLocal = todas.filter((r) => !temLocal(r)), duplas = [];
  const maisPerto = (a) => restam.filter((b) => b !== a)
    .reduce((m, b) => { const d = distancia(a, b); return !m || d < m.d ? { b, d } : m; }, null);
  while (restam.length > 1) {
    const [a, { b }] = restam.map((r) => [r, maisPerto(r)]).reduce((m, x) => (x[1].d > m[1].d ? x : m));
    duplas.push([a, b]);
    restam.splice(restam.indexOf(a), 1);
    restam.splice(restam.indexOf(b), 1);
  }
  const sobra = [...restam, ...semLocal];
  for (let i = 0; i < sobra.length; i += 2) duplas.push(sobra.slice(i, i + 2));
  return duplas;
}
