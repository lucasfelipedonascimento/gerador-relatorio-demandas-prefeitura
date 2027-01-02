/** O tempo de cada leitura da IA, para saber se o aparelho dá conta na velocidade em que a pessoa anda.
 *  Mesmas contas do app (Leituras.kt). Não guarda lugar nem foto. */

const SEGUIDAS = 10000; // ms: intervalo maior que isso é pausa, não leitura lenta
const TRECHO = 5 * 60 * 1000; // ms: começo e fim do mapeamento, para ver se o calor deixa o aparelho lento
const ANDANDO = 2; // m/s

const media = (v) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);
/** O valor que `parte` das leituras não passa (0,5: a do meio; 0,9: só 1 em cada 10 demora mais). */
const ate = (v, parte) => (v.length ? [...v].sort((a, b) => a - b)[Math.ceil(v.length * parte) - 1] : null);

/** lista: [{ t, ms, vel, modelos: { nome: ms }, achados }], em ordem. t: quando a leitura começou. */
export function resumir(lista) {
  if (!lista.length) return null;
  const ms = lista.map((l) => l.ms), entre = [], metros = [], modelos = {};
  for (let i = 1; i < lista.length; i++) {
    const d = lista[i].t - lista[i - 1].t;
    if (d <= 0 || d > SEGUIDAS) continue;
    entre.push(d);
    if (lista[i].vel >= ANDANDO) metros.push((lista[i].vel * d) / 1000);
  }
  for (const l of lista) for (const [nome, v] of Object.entries(l.modelos)) (modelos[nome] ??= []).push(v);
  const inicio = lista[0].t, fim = lista.at(-1).t;
  return {
    leituras: lista.length, mediaMs: media(ms), medianaMs: ate(ms, 0.5), noventaMs: ate(ms, 0.9), maiorMs: Math.max(...ms),
    entreLeiturasMs: media(entre), metrosEntreLeituras: metros.length ? Math.round((metros.reduce((a, b) => a + b, 0) / metros.length) * 10) / 10 : null,
    comecoMs: media(lista.filter((l) => l.t - inicio <= TRECHO).map((l) => l.ms)), fimMs: media(lista.filter((l) => fim - l.t <= TRECHO).map((l) => l.ms)),
    modelos: Object.fromEntries(Object.entries(modelos).sort(([a], [b]) => (a < b ? -1 : 1)).map(([nome, v]) => [nome, { fotos: v.length, mediaMs: media(v), noventaMs: ate(v, 0.9) }])),
  };
}

/** As leituras de um dia, tiradas dos mapeamentos dele. */
export const leiturasDe = (sessoes) => sessoes.flatMap((s) => s.leituras || []).sort((a, b) => a.t - b.t);

/** Uma linha para o resumo do dia. */
export function textoLeituras(r) {
  if (!r) return '';
  const n = (v) => v.toLocaleString('pt-BR');
  return `Leitura da IA: ${n(r.mediaMs)} ms em média, até ${n(r.noventaMs)} ms em 9 de cada 10 fotos`
    + `${r.metrosEntreLeituras ? `, uma a cada ${n(r.metrosEntreLeituras)} m` : ''}.`;
}
