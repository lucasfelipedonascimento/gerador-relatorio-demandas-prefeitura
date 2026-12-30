import visao from './telas/visao.js';
import triagem from './telas/triagem.js';
import detalhe from './telas/detalhe.js';
import andamento from './telas/andamento.js';
import agenda from './telas/agenda.js';
import licitacoes from './telas/licitacoes.js';
import garantia from './telas/garantia.js';
import empresas from './telas/empresas.js';
import empresaCadastro from './telas/empresa-cadastro.js';
import naoFeitas from './telas/nao-feitas.js';
import indicadores from './telas/indicadores.js';
import cidadao from './telas/cidadao/index.js';
import equipe from './telas/equipe/index.js';
import mapaPublico from './telas/mapa-publico/index.js';

export const TELAS = {
  visao, triagem, detalhe, andamento, agenda, licitacoes, garantia, empresas,
  empresa: empresaCadastro, 'nao-feitas': naoFeitas, indicadores, cidadao, equipe, mapa: mapaPublico,
};

/** "#/detalhe/RD-1/recusar" vira { nome: 'detalhe', partes: ['RD-1', 'recusar'] }. */
export function lerEndereco(hash) {
  const [nome, ...partes] = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return TELAS[nome] ? { nome, partes } : { nome: 'visao', partes: [] };
}
