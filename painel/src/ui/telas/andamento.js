import { html } from '../html.js';
import { cabecalho, cartao, escolha, tabela } from '../componentes.js';
import { SITUACOES, estaAberta } from '../../dominio/situacoes.js';
import { compararPorPrioridade } from '../../dominio/prioridade.js';
import { diasEntre } from '../../dominio/datas.js';
import { SECRETARIAS, nomeDoTipo } from '../../dominio/tipos.js';

const COLUNAS = ['emAnalise', 'emLicitacao', 'agendada', 'emExecucao', 'concluida'];
const POR_COLUNA = 5;

function coluna(situacao, lista) {
  const itens = lista.filter((s) => s.situacao === situacao).sort(compararPorPrioridade);
  return html`<section class="coluna"><h2>${SITUACOES[situacao]} <b>${itens.length}</b></h2>
${itens.slice(0, POR_COLUNA).map((s) => html`<a class="ficha" href="#/detalhe/${s.id}"><strong>${nomeDoTipo(s.tipo)}</strong><small>${s.bairro} · ${s.registros} registro(s)</small></a>`)}
${itens.length > POR_COLUNA ? html`<small class="suave">mais ${itens.length - POR_COLUNA}</small>` : ''}</section>`;
}

export default {
  async carregar(ctx, _, { secretaria = '' }) {
    const todas = await ctx.repositorios.solicitacoes.listar();
    return { lista: todas.filter((s) => !secretaria || s.responsavel === secretaria), secretaria, hoje: ctx.hoje() };
  },

  desenhar: ({ lista, secretaria, hoje }) => {
    const paradas = lista.filter((s) => estaAberta(s) && ['emAnalise', 'emLicitacao'].includes(s.situacao))
      .sort((a, b) => a.criadaEm.localeCompare(b.criadaEm)).slice(0, 5);
    return html`
${cabecalho('Andamento', 'Cada cartão é um ponto da cidade, com todos os registros dele',
      escolha('Secretaria', 'secretaria', [['', 'Todas'], ...SECRETARIAS.map((s) => [s, s])], secretaria))}
<div class="quadro">${COLUNAS.map((c) => coluna(c, lista))}</div>
${cartao('Parados há mais tempo', tabela(['Solicitação', 'Situação', 'Dias parada'],
      paradas.map((s) => [`${nomeDoTipo(s.tipo)} · ${s.rua}`, SITUACOES[s.situacao], diasEntre(s.criadaEm, hoje)])))}`;
  },
};
