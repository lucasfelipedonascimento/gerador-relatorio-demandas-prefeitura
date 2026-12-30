/** Único ponto que escolhe onde os dados moram. Para usar um banco real, troque esta função. */
import { criarColecaoEmMemoria } from './memoria.js';
import { SOLICITACOES } from './sementes/solicitacoes.js';
import { EMPRESAS, EQUIPES, LICITACOES } from './sementes/cadastros.js';

export function criarRepositorios() {
  return {
    solicitacoes: criarColecaoEmMemoria(SOLICITACOES, { prefixo: 'RD-2027', inicio: 1 }),
    empresas: criarColecaoEmMemoria(EMPRESAS, { prefixo: 'emp' }),
    equipes: criarColecaoEmMemoria(EQUIPES, { prefixo: 'eq' }),
    licitacoes: criarColecaoEmMemoria(LICITACOES, { prefixo: 'lic' }),
  };
}
