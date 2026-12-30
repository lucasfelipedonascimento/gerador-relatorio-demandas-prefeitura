/** Quem cuida de cada ponto: DNIT (rodovia federal), DER-PB (rodovia estadual) ou prefeitura.
 *  Mesmas regras do app (mobile/src/orgaos.ts). Traçado gerado por scripts/gerar_rodovias.py. */
import { controlado } from '/js/offline.js';

const PERTO = 25; // m do eixo da pista: meia largura mais o erro comum do GPS

export const ORGAOS = {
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

let trechos = [];
let carga = null;

/** Sem o arquivo, tudo fica com a prefeitura e a pessoa escolhe na revisão. */
export function carregarRodovias() {
  carga ??= controlado.then(() => fetch('/dados/rodovias.json'))
    .then((r) => { if (!r.ok) throw new Error('rodovias'); return r.json(); })
    .then((d) => { trechos = d.trechos; })
    .catch((e) => { console.warn(e); carga = null; });
  return carga;
}

/** A rodovia mais próxima do ponto, se ele estiver em cima dela. */
export function rodoviaEm(lat, lon) {
  if (lat === null || lon === null) return null;
  const kx = 111195 * Math.cos((lat * Math.PI) / 180), ky = 111195;
  let melhor = null, menor = PERTO;
  for (const t of trechos) {
    for (let i = 1; i < t.p.length; i++) {
      // o trecho em metros, com o ponto na origem
      const ax = (t.p[i - 1][1] - lon) * kx, ay = (t.p[i - 1][0] - lat) * ky;
      const dx = (t.p[i][1] - lon) * kx - ax, dy = (t.p[i][0] - lat) * ky - ay;
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(ax + f * dx, ay + f * dy);
      if (d <= menor) { menor = d; melhor = t; }
    }
  }
  return melhor;
}

export const sugerido = (o) => rodoviaEm(o.lat, o.lon)?.o || 'mun';

/** O destino escolhido na revisão ou, sem escolha, o sugerido pelo GPS. */
export const orgaoDe = (o) => (ORGAOS[o.orgao] ? o.orgao : sugerido(o));
