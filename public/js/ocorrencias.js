import { metros } from '/js/util.js';
import { chaveBairro } from '/js/enderecos.js';

/** Agrupa os problemas registrados por dia e por bairro. */
export const SEM_BAIRRO = 'Sem bairro';

export function diaDe(t) {
  const d = new Date(t), n = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`;
}
export const textoDia = (dia) => dia.split('-').reverse().join('/');
export const bairroDe = (o) => o.endereco?.bairro || SEM_BAIRRO;

/** O registro principal e as outras fotos do mesmo problema. */
export const tudo = (o) => [o, ...(o.mais || [])];

/** Cada problema uma vez só, com as fotos juntadas em `mais`. */
export function unir(registros) {
  const principais = new Set(registros.filter((o) => !o.junto).map((o) => o.id));
  const lista = registros.filter((o) => !principais.has(o.junto));
  for (const p of lista) {
    const mais = registros.filter((o) => o.junto === p.id && principais.has(o.junto)).sort((a, b) => a.t - b.t);
    p.mais = mais.length ? mais : undefined;
  }
  return lista;
}

/** Junta as fotos em um problema só; valem o tipo e o endereço do primeiro. Devolve os que mudaram. */
export function juntar([principal, ...outros]) {
  const resto = outros.flatMap(tudo);
  for (const o of resto) { o.junto = principal.id; o.mais = undefined; }
  principal.mais = [...(principal.mais || []), ...resto];
  principal.urgente = principal.urgente || resto.some((o) => o.urgente);
  principal.escola = principal.escola || resto.some((o) => o.escola);
  return [principal, ...resto];
}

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

/** Urgência e proximidade de escola ou hospital, marcadas na revisão. */
export const textoGravidade = (o) =>
  [o.urgente && 'Urgente', o.escola && 'Perto de escola ou hospital'].filter(Boolean).join(' · ');

const mesmoLocal = (a, b) => a.tipo === b.tipo && a.lat !== null && b.lat !== null
  && metros(a.lat, a.lon, b.lat, b.lon) < RAIO_MESMO_LOCAL;

const RAIO_MESMO_LADO = 200; // m: trecho da rua em que o lado escolhido vale para os vizinhos
const MESMO_TRAJETO = 60 * 60 * 1000; // ms: só os mapeados na mesma passada pela rua

/** Os dois bairros em dúvida, na mesma ordem para qualquer um dos lados. */
const parDe = (e) => [e.bairro, e.outro.bairro].map(chaveBairro).sort().join('|');

/**
 * Na rua de divisa, quem confirmou o bairro de um problema estava daquele lado: a escolha vale para os
 * outros problemas ainda em dúvida entre os mesmos dois bairros, no mesmo trecho e no mesmo trajeto.
 * Chame antes de mudar o endereço de `alvo`. Muda o endereço dos vizinhos e devolve os que mudaram.
 */
export function mesmoLado(todas, alvo, bairro) {
  const e = alvo.endereco;
  if (!e?.outro || alvo.lat == null) return [];
  const par = parDe(e), lado = chaveBairro(bairro);
  const vizinhos = todas.filter((o) => o !== alvo && o.endereco?.outro && o.lat != null
    && o.endereco.rua === e.rua && parDe(o.endereco) === par
    && Math.abs(o.t - alvo.t) <= MESMO_TRAJETO && metros(o.lat, o.lon, alvo.lat, alvo.lon) <= RAIO_MESMO_LADO);
  for (const o of vizinhos) {
    const { outro, ...resto } = o.endereco;
    // com a grafia escolhida, para não separar "Mucumagro" de "Mucu Magro" no documento
    o.endereco = { ...(chaveBairro(resto.bairro) === lado ? resto : { ...resto, ...outro }), bairro };
  }
  return vizinhos;
}

/**
 * Marca (ou reabre, com `quando` nulo) o registro e os outros do mesmo problema.
 * Devolve os que mudaram, para salvar.
 */
export function resolver(todas, alvo, quando) {
  const mudados = todas.filter((o) => o === alvo || (mesmoLocal(o, alvo) && (quando ? !o.resolvido : o.resolvido === alvo.resolvido)));
  const comFotos = mudados.flatMap(tudo);
  comFotos.forEach((o) => { o.resolvido = quando; });
  return comFotos;
}

/**
 * Preenche `antes` com a data do primeiro registro do mesmo problema em um dia anterior.
 * Não conta registro desmarcado (foi alarme falso) nem resolvido antes deste dia (voltou: é novo).
 */
export function marcarAnteriores(todas) {
  const vistos = [];
  for (const o of [...todas].sort((a, b) => a.t - b.t)) {
    o.antes = null;
    if (o.lat === null) continue;
    const primeiro = vistos.find((v) => mesmoLocal(v, o) && diaDe(v.t) < diaDe(o.t)
      && !(v.resolvido && diaDe(v.resolvido) <= diaDe(o.t)));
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
