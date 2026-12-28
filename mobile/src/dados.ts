import type { Registro } from '../modules/mapeamento';

// Mesmas regras e textos do PWA (public/js).

export const TIPOS: Record<string, { nome: string; curto: string }> = {
  buraco: { nome: 'Buraco na via', curto: 'Buraco' },
  lixo: { nome: 'Lixo acumulado', curto: 'Lixo' },
  entulho: { nome: 'Entulho descartado', curto: 'Entulho' },
  mato: { nome: 'Mato alto', curto: 'Mato alto' },
  bueiro: { nome: 'Bueiro aberto ou danificado', curto: 'Bueiro' },
  iluminacao: { nome: 'Iluminação pública com defeito', curto: 'Iluminação' },
  faixa: { nome: 'Faixa de pedestre apagada', curto: 'Faixa apagada' },
  lombada: { nome: 'Lombada com pintura apagada', curto: 'Lombada apagada' },
  semaforo: { nome: 'Pedido de instalação de semáforo', curto: 'Novo semáforo' },
  sinalizacao: { nome: 'Pedido de sinalização (placa, faixa ou lombada)', curto: 'Nova sinalização' },
};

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
const data = (t: number) => textoDia(diaDe(t));
export const dataCurta = (t: number) => {
  const d = new Date(t);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
};

export const bairroDe = (r: Registro) => r.bairro || SEM_BAIRRO;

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

function textoEndereco(r: Registro) {
  return [
    r.rua && (r.numero ? `${r.rua}, próximo ao nº ${r.numero}` : r.rua),
    r.bairro,
    r.cep && `CEP ${formatarCep(r.cep)}`,
  ].filter(Boolean).join(', ');
}

export function textoDemanda(abertura: string, itens: Registro[]) {
  const linhas = itens.map((r, i) => {
    const onde = textoEndereco(r)
      || (r.lat !== null && r.lon !== null ? `coordenadas ${r.lat.toFixed(5)}, ${r.lon.toFixed(5)}` : 'local não informado');
    return `${i + 1}. ${TIPOS[r.tipo].nome}: ${onde} (${data(r.quando)}).${r.obs ? ` Obs.: ${r.obs}` : ''}`;
  });
  return [abertura.trim(), ...linhas].join('\n');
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
