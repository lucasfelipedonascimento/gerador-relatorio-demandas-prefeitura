import Mapeamento, { type Correcao, type Registro, type ResumoLeituras } from '../modules/mapeamento';
import { viaEmDuvida } from './orgaos';

// Mesmas regras e textos do PWA (public/js).

export const TIPOS: Record<string, { nome: string; curto: string; visto?: string; experimental?: boolean }> = {
  buraco: { nome: 'Buraco na via', curto: 'Buraco' },
  rachadura: { nome: 'Rachadura no asfalto', curto: 'Rachadura', experimental: true },
  lixo: { nome: 'Lixo acumulado', curto: 'Lixo' },
  entulho: { nome: 'Entulho descartado', curto: 'Entulho' },
  mato: { nome: 'Mato alto', curto: 'Mato alto' },
  bueiro: { nome: 'Bueiro aberto ou danificado', curto: 'Bueiro' },
  iluminacao: { nome: 'Iluminação pública com defeito', curto: 'Iluminação' },
  faixa: { nome: 'Faixa de pedestre apagada', curto: 'Faixa apagada', experimental: true },
  linha: { nome: 'Linha da rua com pintura apagada', curto: 'Linha apagada', experimental: true },
  ciclofaixa: { nome: 'Ciclofaixa com pintura apagada', curto: 'Ciclofaixa apagada', experimental: true },
  lombada: { nome: 'Lombada com pintura apagada', curto: 'Lombada apagada', visto: 'Lombada', experimental: true },
  semaforo: { nome: 'Pedido de instalação de semáforo', curto: 'Novo semáforo' },
  sinalizacao: { nome: 'Pedido de sinalização (placa, faixa ou lombada)', curto: 'Nova sinalização' },
  pichacao: { nome: 'Pichação', curto: 'Pichação', experimental: true },
  placa: { nome: 'Placa de trânsito vandalizada, suja ou danificada', curto: 'Placa vandalizada', experimental: true },
  calcamento: { nome: 'Rua sem calçamento', curto: 'Sem calçamento', experimental: true },
  calcada: { nome: 'Calçada quebrada ou inexistente', curto: 'Calçada' },
  poda: { nome: 'Árvore caída ou galhos para coleta', curto: 'Poda/galhos', experimental: true },
  alagamento: { nome: 'Alagamento ou água acumulada', curto: 'Alagamento', experimental: true },
  esgoto: { nome: 'Vazamento de água ou esgoto', curto: 'Vazamento/esgoto' },
};

/** Tipos que a IA contorna em cores: a cor (a mesma de Tinta.kt), o nome na lista de cores, o que é e a frase da revisão. */
export const CONTORNOS: Record<string, { cor: string; nome: string; oque: string; visto: string }> = {
  entulho: { cor: '#ff8a1f', nome: 'Entulho', oque: 'Restos de obra jogados na rua', visto: 'Restos de obra no chão' },
  lixo: { cor: '#ff50d8', nome: 'Lixo', oque: 'Sacos, caixas e restos acumulados', visto: 'Sacos, caixas e restos' },
  poda: { cor: '#35d0ff', nome: 'Galhos', oque: 'Monte no chão, para coleta de poda', visto: 'Monte no chão para coleta' },
  pichacao: { cor: '#a98bff', nome: 'Pichação e grafite', oque: 'Escrita ou desenho em muro e parede', visto: 'Escrita ou desenho na parede' },
  mato: { cor: '#a6f03c', nome: 'Mato alto', oque: 'Mato que cresceu na calçada ou no terreno', visto: 'Mato crescido' },
};
/** `naoE`: a pessoa disse que a IA errou e que não é problema. Fica fora do documento. */
export const NAO_E: Record<string, string> = { material: 'Material de obra', nada: 'Nenhum' };

/** O que oferecer em "A IA errou?": [tipo ou motivo, texto]. */
export function opcoesDe(r: Registro): [string, string][] {
  if (r.manual || !CONTORNOS[r.tipo]) return [];
  const tipos = (r.tipoIA || r.tipo) === 'pichacao' ? ['pichacao'] : ['lixo', 'entulho', 'poda', 'mato'];
  return [...tipos.map((t): [string, string] => [t, t === 'pichacao' ? TIPOS[t].curto : CONTORNOS[t].nome]),
    ...Object.entries(NAO_E).filter(([k]) => k === 'nada' || tipos.length > 1)];
}

/** A IA acha a lombada, mas não sabe se a tinta está gasta: quem responde é a pessoa, na revisão. */
export const nomeDe = (r: Registro) => r.naoE === 'material' ? 'Material de obra' : r.naoE ? 'Não é problema' : r.pintura === 'conferir' ? 'Lombada' : r.pintura === 'boa' ? 'Lombada com pintura boa' : TIPOS[r.tipo].nome;

export const MAX_FOTOS = 10;
export const SEM_BAIRRO = 'Sem bairro';

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
export const digitos = (v: string) => v.replace(/\D/g, '');
export const formatarCep = (v: string) => digitos(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');

const dois = (n: number) => String(n).padStart(2, '0');
export const diaDe = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
};
export const textoDia = (dia: string) => dia.split('-').reverse().join('/');
export const data = (t: number) => textoDia(diaDe(t));
export const dataCurta = (t: number) => {
  const d = new Date(t);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

export const bairroDe = (r: Registro) => r.bairro || SEM_BAIRRO;

/** O registro principal e as outras fotos do mesmo problema. */
export const tudo = (r: Registro) => [r, ...(r.mais ?? [])];

/** Cada problema uma vez só, com as fotos juntadas em `mais`. */
export function unir(registros: Registro[]): Registro[] {
  const principais = new Set(registros.filter((r) => !r.junto).map((r) => r.id));
  const mais = new Map<string, Registro[]>();
  for (const r of registros) if (principais.has(r.junto)) mais.set(r.junto, [...(mais.get(r.junto) ?? []), r]);
  return registros.filter((r) => !principais.has(r.junto))
    .map((r) => ({ ...r, mais: mais.get(r.id)?.sort((a, b) => a.quando - b.quando) }));
}

/** Junta as fotos em um problema só; valem o tipo e o endereço do primeiro. */
export async function juntar([principal, ...outros]: Registro[]) {
  const resto = outros.flatMap(tudo);
  for (const r of resto) await Mapeamento.atualizarRegistro(r.id, { junto: principal.id });
  await Mapeamento.atualizarRegistro(principal.id, {
    urgente: principal.urgente || resto.some((r) => r.urgente),
    escola: principal.escola || resto.some((r) => r.escola),
  });
}

/** Desfaz: cada foto volta a ser um problema. */
export async function separar(r: Registro) {
  for (const m of r.mais ?? []) await Mapeamento.atualizarRegistro(m.id, { junto: '' });
}

export type Grupo = { chave: string; dia: string; bairro: string; itens: Registro[] };

/** Um grupo por dia e bairro, do mais recente para o mais antigo. */
export function agrupar(registros: Registro[]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const r of registros) {
    const dia = diaDe(r.quando);
    const bairro = bairroDe(r);
    const chave = `${dia}|${bairro}`;
    const g = grupos.get(chave) ?? { chave, dia, bairro, itens: [] };
    g.itens.push(r);
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.bairro.localeCompare(b.bairro));
}

const RAIO_MESMO_LOCAL = 20; // m: o mesmo tipo de problema nesse raio é o mesmo problema

/** Urgência e proximidade de escola ou hospital, marcadas na revisão. */
export const textoGravidade = (r: Registro) =>
  [r.urgente && 'Urgente', r.escola && 'Perto de escola ou hospital'].filter(Boolean).join(' · ');

export const vaiNoDocumento = (r: Registro) => r.incluir && !r.resolvido;

const mesmoLocal = (a: Registro, b: Registro) => a.tipo === b.tipo && a.lat !== null && a.lon !== null
  && b.lat !== null && b.lon !== null && metros(a.lat, a.lon, b.lat, b.lon) < RAIO_MESMO_LOCAL;

const RAIO_MESMO_LADO = 200; // m: trecho da rua em que o lado escolhido vale para os vizinhos
const MESMO_TRAJETO = 60 * 60 * 1000; // ms: só os mapeados na mesma passada pela rua

/** A base tem o mesmo bairro escrito de dois jeitos ("Mucumagro" e "Mucu Magro"). */
const chaveBairro = (b: string) => semAcento(b).replace(/[^a-z0-9]/g, '');
/** Os dois bairros em dúvida, na mesma ordem para qualquer um dos lados. */
const parDe = (r: Registro) => [r.bairro, r.outroBairro].map(chaveBairro).sort().join('|');

/** Correção que fixa o bairro de um registro em dúvida: o dele ou o da calçada da frente. */
// com a grafia escolhida, para não separar "Mucumagro" de "Mucu Magro" no documento
export const ladoEscolhido = (r: Registro, bairro: string): Correcao => chaveBairro(r.bairro) === chaveBairro(bairro)
  ? { bairro, outroBairro: '' }
  : { bairro, cep: r.outroCep, numero: r.outroNumero, outroBairro: '' };

/**
 * Na rua de divisa, quem confirmou o bairro de um problema estava daquele lado: a escolha vale também
 * para os outros ainda em dúvida entre os mesmos dois bairros, no mesmo trecho e no mesmo trajeto.
 * Devolve quantos vizinhos mudaram.
 */
export async function escolherLado(todos: Registro[], alvo: Registro, bairro: string) {
  const vizinhos = alvo.lat === null || alvo.lon === null ? [] : todos.filter((r) => r.id !== alvo.id && !!r.outroBairro
    && r.lat !== null && r.lon !== null && r.rua === alvo.rua && parDe(r) === parDe(alvo)
    && Math.abs(r.quando - alvo.quando) <= MESMO_TRAJETO && metros(r.lat, r.lon, alvo.lat!, alvo.lon!) <= RAIO_MESMO_LADO);
  for (const r of [alvo, ...vizinhos]) await Mapeamento.atualizarRegistro(r.id, ladoEscolhido(r, bairro));
  return vizinhos.length;
}

/** Marca (ou reabre, com `quando` zero) o registro e os outros do mesmo problema. */
export async function resolver(todos: Registro[], alvo: Registro, quando: number) {
  const mudados = todos.filter((r) => r.id === alvo.id
    || (mesmoLocal(r, alvo) && (quando ? !r.resolvido : r.resolvido === alvo.resolvido)));
  for (const r of mudados.flatMap(tudo)) await Mapeamento.atualizarRegistro(r.id, { resolvido: quando });
}

/**
 * Preenche `antes` com a data do primeiro registro do mesmo problema em um dia anterior.
 * Não conta registro desmarcado (foi alarme falso) nem resolvido antes deste dia (voltou: é novo).
 */
export function marcarAnteriores(todos: Registro[]): Registro[] {
  const vistos: Registro[] = [];
  const datas = new Map<string, number>();
  for (const r of [...todos].sort((a, b) => a.quando - b.quando)) {
    if (r.lat === null || r.lon === null) continue;
    const primeiro = vistos.find((v) => mesmoLocal(v, r) && diaDe(v.quando) < diaDe(r.quando)
      && !(v.resolvido && diaDe(v.resolvido) <= diaDe(r.quando)));
    if (primeiro) datas.set(r.id, primeiro.quando);
    if (r.incluir) vistos.push(r);
  }
  return todos.map((r) => ({ ...r, antes: datas.get(r.id) }));
}

export const jaMapeados = (itens: Registro[]) => {
  const n = itens.filter((r) => r.antes).length;
  return n ? ` · ${plural(n, 'já mapeado antes', 'já mapeados antes')}` : '';
};

export const aConferir = (itens: Registro[]) => {
  const n = itens.filter((r) => r.pintura === 'conferir').length;
  const vias = itens.filter(viaEmDuvida).length;
  return (n ? ` · ${plural(n, 'lombada a conferir', 'lombadas a conferir')}` : '') + (vias ? ` · ${plural(vias, 'via a confirmar', 'vias a confirmar')}` : '');
};

/** Uma linha para o resumo do dia. */
export const textoLeituras = (r: ResumoLeituras) => {
  const n = (v: number) => v.toLocaleString('pt-BR');
  return `Leitura da IA: ${n(r.mediaMs)} ms em média, até ${n(r.noventaMs)} ms em 9 de cada 10 fotos${r.metrosEntreLeituras ? `, uma a cada ${n(r.metrosEntreLeituras)} m` : ''}.`;
};

/** Distância em metros (aproximação plana, exata o bastante dentro da cidade). */
function metros(aLat: number, aLon: number, bLat: number, bLon: number) {
  const x = (aLon - bLon) * Math.cos((aLat * Math.PI) / 180);
  return Math.hypot(aLat - bLat, x) * 111195;
}

/** Junta os registros da mesma rua, na ordem em que cada rua aparece. */
export function porRua(itens: Registro[]) {
  const ruas = new Map<string, Registro[]>();
  for (const r of itens) {
    const chave = semAcento(`${r.rua}|${r.bairro}`);
    ruas.set(chave, [...(ruas.get(chave) ?? []), r]);
  }
  return [...ruas.values()];
}

/** Menor distância, em metros, entre um problema de uma rua e um da outra. */
function distancia(a: Registro[], b: Registro[]) {
  let menor = Infinity;
  for (const p of a) {
    for (const q of b) {
      if (p.lat === null || p.lon === null || q.lat === null || q.lon === null) continue;
      menor = Math.min(menor, metros(p.lat, p.lon, q.lat, q.lon));
    }
  }
  return menor;
}

/**
 * Ruas em duplas de vizinhas, para documentos com no máximo 2 ruas cada.
 * Começa pela rua mais isolada, para ela não sobrar com um par distante.
 */
export function duplasDeRuas(itens: Registro[]) {
  const todas = porRua(itens);
  const temLocal = (rua: Registro[]) => rua.some((r) => r.lat !== null);
  const restam = todas.filter(temLocal);
  const duplas: Registro[][][] = [];
  const maisPerto = (a: Registro[]) => restam.filter((b) => b !== a)
    .map((b) => ({ a, b, d: distancia(a, b) }))
    .reduce((m, x) => (x.d < m.d ? x : m));
  while (restam.length > 1) {
    const { a, b } = restam.map(maisPerto).reduce((m, x) => (x.d > m.d ? x : m));
    duplas.push([a, b]);
    restam.splice(restam.indexOf(a), 1);
    restam.splice(restam.indexOf(b), 1);
  }
  const sobra = [...restam, ...todas.filter((r) => !temLocal(r))];
  for (let i = 0; i < sobra.length; i += 2) duplas.push(sobra.slice(i, i + 2));
  return duplas;
}

const numeros = (n: number[]) =>
  (n.length > 1 ? `fotos ${n.slice(0, -1).join(', ')} e ${n[n.length - 1]}` : `foto ${n[0]}`);

/** Um bloco por rua (nome, CEP e bairro) com os problemas em tópicos. */
export function textoDemanda(abertura: string, itens: Registro[]) {
  let foto = 0; // mesma numeração das legendas
  const blocos = porRua(itens).map((grupo) => {
    // o IBGE não tem acentos: se algum registro já veio com a grafia correta, usa essa
    const e = grupo.find((r) => /[^\x00-\x7f]/.test(r.rua || '')) ?? grupo[0];
    const ceps = [...new Set(grupo.map((r) => r.cep).filter(Boolean))].map(formatarCep);
    const titulo = [e.rua || 'Local sem rua identificada', ceps.length && `${ceps.length > 1 ? 'CEPs' : 'CEP'} ${ceps.join(' e ')}`, e.bairro]
      .filter(Boolean).join(', ');
    const topicos = grupo.map((r) => {
      const coordenadas = r.lat !== null && r.lon !== null ? `coordenadas ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}` : 'local não informado';
      const onde = !r.rua ? `, ${coordenadas}` : r.numero ? `, próximo ao nº ${r.numero}` : '';
      return `- ${TIPOS[r.tipo].nome}${onde} (${data(r.quando)}, ${numeros(tudo(r).map(() => ++foto))}).${r.antes ? ` Já registrado em ${data(r.antes)}.` : ''}${r.urgente ? ' Urgente.' : ''}${r.escola ? ' Perto de escola ou hospital.' : ''}${r.obs ? ` Obs.: ${r.obs}` : ''}`;
    });
    return [titulo, ...topicos].join('\n');
  });
  return [abertura.trim(), ...blocos].join('\n\n');
}

export const legenda = (r: Registro, i: number) =>
  `Foto ${i + 1}: ${TIPOS[r.tipo].nome}${r.rua ? `. ${r.rua}${r.numero ? `, nº ${r.numero}` : ''}` : ''}`.slice(0, 160);

type ViaCep = { logradouro: string; bairro: string; localidade: string; uf: string; erro?: boolean };
const consultas = new Map<string, Promise<ViaCep | null>>();

export function consultarCep(cep: string) {
  let consulta = consultas.get(cep);
  if (!consulta) {
    consulta = fetch(`https://viacep.com.br/ws/${cep}/json/`)
      .then((r) => r.json() as Promise<ViaCep>)
      .then((d) => (d.erro ? null : d))
      .catch(() => {
        consultas.delete(cep);
        return null;
      });
    consultas.set(cep, consulta);
  }
  return consulta;
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O IBGE publica os nomes sem acento; quando é a mesma rua, usa a grafia do ViaCEP. */
export async function acentuar(r: Registro) {
  if (r.cep.length !== 8) return null;
  const d = await consultarCep(r.cep);
  if (!d) return null;
  const rua = d.logradouro && semAcento(d.logradouro) === semAcento(r.rua) ? d.logradouro : r.rua;
  const bairro = d.bairro && semAcento(d.bairro) === semAcento(r.bairro) ? d.bairro : r.bairro;
  return rua !== r.rua || bairro !== r.bairro ? { rua, bairro } : null;
}
