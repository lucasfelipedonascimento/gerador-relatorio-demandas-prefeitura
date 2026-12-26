/** GPS -> rua, bairro e CEP, sem internet nem serviço externo.
 *  Base: CNEFE / Censo 2022 (IBGE), gerada por scripts/gerar_enderecos.py. */
import { controlado } from '/js/offline.js';

const RAIO_MAX = 150; // m: além disso, considera fora da área coberta
const RAIO_NUMERO = 40; // m: só cita um número de imóvel se ele estiver perto
const METROS_POR_UNIDADE = 1.11195; // 1e-5 grau de latitude

let base = null;

export function carregarEnderecos() {
  base ??= controlado.then(() => Promise.all([
    fetch('/dados/enderecos.json').then((r) => { if (!r.ok) throw new Error('base de endereços'); return r.json(); }),
    fetch('/dados/enderecos.bin').then((r) => { if (!r.ok) throw new Error('base de endereços'); return r.arrayBuffer(); }),
  ])).then(([meta, bin]) => ({ meta, p: new Uint16Array(bin) })).catch((e) => { base = null; throw e; });
  return base;
}

export async function buscarEndereco(lat, lon) {
  const { meta, p } = await carregarEnderecos();
  const la = lat * 1e5 - meta.lat0, lo = lon * 1e5 - meta.lon0;
  const cos = Math.cos((lat * Math.PI) / 180), faixa = RAIO_MAX / METROS_POR_UNIDADE;

  let a = 0, b = p.length / 4; // busca binária: primeiro ponto dentro da faixa de latitude
  while (a < b) { const m = (a + b) >> 1; if (p[m * 4] < la - faixa) a = m + 1; else b = m; }

  let melhor = -1, menor = Infinity;
  for (let i = a; i < p.length / 4 && p[i * 4] <= la + faixa; i++) {
    const dx = (p[i * 4 + 1] - lo) * cos, dy = p[i * 4] - la, d = dx * dx + dy * dy;
    if (d < menor) { menor = d; melhor = i; }
  }
  const distancia = Math.sqrt(menor) * METROS_POR_UNIDADE;
  if (melhor < 0 || distancia > RAIO_MAX) return null;
  const [rua, cep, bairro] = meta.ruas[p[melhor * 4 + 2]];
  const numero = distancia <= RAIO_NUMERO ? p[melhor * 4 + 3] : 0;
  return { rua, numero: numero || '', bairro, cep, cidade: meta.cidade, uf: meta.uf };
}

const semAcento = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const consultas = new Map();

/** Consulta o ViaCEP. Devolve null se não achar ou se estiver sem internet. */
export function consultarCep(cep) {
  if (!consultas.has(cep)) {
    consultas.set(cep, fetch(`https://viacep.com.br/ws/${cep}/json/`).then((r) => r.json())
      .then((d) => (d.erro ? null : d)).catch(() => { consultas.delete(cep); return null; }));
  }
  return consultas.get(cep);
}

/** O IBGE publica os nomes sem acento; quando é a mesma rua, usa a grafia do ViaCEP. */
export async function acentuar(e) {
  if (!e?.cep) return e;
  const d = await consultarCep(e.cep);
  if (!d) return e;
  return {
    ...e,
    rua: semAcento(d.logradouro) === semAcento(e.rua) ? d.logradouro : e.rua,
    bairro: semAcento(d.bairro) === semAcento(e.bairro) ? d.bairro : e.bairro,
  };
}
