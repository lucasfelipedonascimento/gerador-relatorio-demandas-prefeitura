// Quem cuida de cada ponto: DNIT (rodovia federal), DER-PB (rodovia estadual) ou prefeitura.
// Mesmas regras do PWA (public/js/orgaos.js). rodovias.json é gerado por scripts/gerar_rodovias.py.
import type { Registro } from '../modules/mapeamento';
import rodovias from './rodovias.json';

const PERTO = 25; // m do eixo da pista: meia largura mais o erro comum do GPS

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

/** A rodovia mais próxima do ponto, se ele estiver em cima dela. */
export function rodoviaEm(lat: number | null, lon: number | null) {
  if (lat === null || lon === null) return null;
  const kx = 111195 * Math.cos((lat * Math.PI) / 180);
  const ky = 111195;
  let melhor: (typeof rodovias.trechos)[number] | null = null;
  let menor = PERTO;
  for (const t of rodovias.trechos) {
    for (let i = 1; i < t.p.length; i++) {
      // o trecho em metros, com o ponto na origem
      const ax = (t.p[i - 1][1] - lon) * kx;
      const ay = (t.p[i - 1][0] - lat) * ky;
      const dx = (t.p[i][1] - lon) * kx - ax;
      const dy = (t.p[i][0] - lat) * ky - ay;
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + f * dx, ay + f * dy);
      if (d <= menor) {
        menor = d;
        melhor = t;
      }
    }
  }
  return melhor;
}

export const sugerido = (r: Registro): Orgao => (rodoviaEm(r.lat, r.lon)?.o as Orgao) ?? 'mun';

/** O destino escolhido na revisão ou, sem escolha, o sugerido pelo GPS. */
export const orgaoDe = (r: Registro): Orgao => (r.orgao in ORGAOS ? (r.orgao as Orgao) : sugerido(r));
