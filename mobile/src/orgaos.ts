// Quem cuida de cada ponto: DNIT (rodovia federal), DER-PB (rodovia estadual) ou prefeitura.
// Mesmas regras do PWA (public/js/orgaos.js). rodovias.json é gerado por scripts/gerar_rodovias.py.
import type { Registro } from '../modules/mapeamento';
import rodovias from './rodovias.json';

const PERTO = 25; // m do eixo da pista: meia largura mais o erro comum do GPS
const SEGUE = 30; // graus: até aqui o movimento acompanha a rodovia
const CRUZA = 50; // graus: daqui para cima a pessoa atravessa a rodovia

export type Orgao = 'dnit' | 'der' | 'mun';

export const ORGAOS: Record<Orgao, {
  curto: string; selo: string; detalhe: string; para: string; canal: string; url: string | null;
}> = {
  dnit: {
    curto: 'DNIT', selo: 'Federal · DNIT', detalhe: 'Rodovia federal',
    para: 'Ao Departamento Nacional de Infraestrutura de Transportes (DNIT)',
    canal: 'pela ouvidoria, no Fala.BR', url: 'https://falabr.cgu.gov.br',
  },
  der: {
    curto: 'DER-PB', selo: 'Estadual · DER-PB', detalhe: 'Rodovia estadual',
    para: 'Ao Departamento de Estradas de Rodagem da Paraíba (DER-PB)',
    canal: 'pela Ouvidoria do Estado', url: 'https://ouvidoria.pb.gov.br/registre-sua-demanda',
  },
  mun: {
    curto: 'Prefeitura', selo: 'Municipal · Prefeitura', detalhe: 'Ruas da cidade',
    para: 'À Prefeitura Municipal de João Pessoa',
    canal: 'pelo app “João Pessoa na Palma da Mão”', url: null,
  },
};

export const IDS = Object.keys(ORGAOS) as Orgao[];

type Rodovia = (typeof rodovias.trechos)[number];
export type Indicado = { orgao: Orgao; rodovia: Rodovia | null; duvida: boolean };
/** O que a regra usa do registro. */
type Lugar = Pick<Registro, 'lat' | 'lon' | 'rumo' | 'rua'>;

/** As rodovias em cima do ponto, da mais próxima para a mais distante, com o ângulo entre cada uma e o movimento. */
function rodoviasEm(lat: number | null, lon: number | null, rumo: number | null) {
  const perto: { t: Rodovia; d: number; angulo: number | null }[] = [];
  if (lat === null || lon === null) return perto;
  const kx = 111195 * Math.cos((lat * Math.PI) / 180);
  const ky = 111195;
  for (const t of rodovias.trechos) {
    for (let i = 1; i < t.p.length; i++) {
      // o trecho em metros, com o ponto na origem
      const ax = (t.p[i - 1][1] - lon) * kx;
      const ay = (t.p[i - 1][0] - lat) * ky;
      const dx = (t.p[i][1] - lon) * kx - ax;
      const dy = (t.p[i][0] - lat) * ky - ay;
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + f * dx, ay + f * dy);
      if (d > PERTO) continue;
      const giro = Math.abs((Math.atan2(dx, dy) * 180) / Math.PI - (rumo ?? 0)) % 180; // ida e volta são a mesma via
      perto.push({ t, d, angulo: Number.isFinite(rumo) ? Math.min(giro, 180 - giro) : null });
    }
  }
  return perto.sort((a, b) => a.d - b.d);
}

/**
 * Quem cuida do ponto pelo GPS. No cruzamento, a direção do movimento separa a rodovia da rua que passa por
 * ela: quem segue a rodovia está nela, quem a atravessa está na rua da cidade. Parado, ou com ângulo no meio,
 * fica a rodovia com `duvida`, e a revisão pergunta. Endereço de rodovia não deixa dúvida.
 */
export function indicado(r: Lugar): Indicado {
  const perto = rodoviasEm(r.lat, r.lon, r.rumo);
  if (!perto.length) return { orgao: 'mun', rodovia: null, duvida: false };
  const nela = perto.find((x) => x.angulo !== null && x.angulo <= SEGUE) ?? perto[0];
  const rodovia = nela.t;
  const orgao = rodovia.o as Orgao;
  if (/^rodovia\b/i.test(r.rua)) return { orgao, rodovia, duvida: false };
  if (perto.every((x) => x.angulo !== null && x.angulo >= CRUZA)) return { orgao: 'mun', rodovia, duvida: false };
  return { orgao, rodovia, duvida: nela.angulo === null || nela.angulo > SEGUE };
}

/** O destino escolhido na revisão ou, sem escolha, o indicado pelo GPS. */
export const orgaoDe = (r: Registro): Orgao => (r.orgao in ORGAOS ? (r.orgao as Orgao) : indicado(r).orgao);

/** Falta a pessoa dizer se o problema está na rua da cidade ou na rodovia. */
export const viaEmDuvida = (r: Registro) => !(r.orgao in ORGAOS) && !r.resolvido && indicado(r).duvida;

/** O aviso em Corrigir, quando há rodovia por perto. */
export const notaDaVia = ({ orgao, rodovia, duvida }: Indicado) => {
  if (!rodovia) return '';
  if (duvida) return `O ponto fica junto da ${rodovia.r}, e o GPS não deu certeza da via. Confira antes de enviar.`;
  if (orgao === 'mun') return `O ponto fica junto da ${rodovia.r}, mas o trajeto atravessava a rodovia. Confira antes de enviar.`;
  return `O GPS indica que o ponto está na ${rodovia.r}. Perto de marginal ou viaduto, confira antes de enviar.`;
};
