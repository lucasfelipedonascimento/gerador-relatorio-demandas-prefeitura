import { html } from '../html.js';
import { barra, cabecalho, cartao, link, numero, selo } from '../componentes.js';
import { mapa } from '../ilustracoes.js';
import { nomeDoTipo } from '../../dominio/tipos.js';
import { estaAberta } from '../../dominio/situacoes.js';
import { formatarData } from '../../dominio/datas.js';

const NUMEROS = [
  ['recebida', 'Recebidas', 'esperando triagem'], ['emAnalise', 'Em análise', 'vistoria ou orçamento'],
  ['emLicitacao', 'Em licitação', 'aguardando contrato'], ['agendada', 'Agendadas', 'com data e equipe'],
  ['concluida', 'Concluídas', 'no período'], ['naoSeraFeita', 'Não serão feitas', 'com motivo informado'],
];

export default {
  async carregar(ctx) {
    const todas = await ctx.repositorios.solicitacoes.listar();
    return { ...(await ctx.indicadores.visaoGeral()), abertas: todas.filter(estaAberta), hoje: ctx.hoje() };
  },

  desenhar: ({ porSituacao, porResponsavel, porBairro, chegando, abertas, hoje }) => html`
${cabecalho('Visão geral', `${formatarData(hoje)} · todas as secretarias`, link('Abrir triagem', '#/triagem', 'botao primario'))}
<div class="numeros">${NUMEROS.map(([s, rotulo, detalhe]) => numero(porSituacao[s] ?? 0, rotulo, detalhe, s))}</div>
<div class="colunas">
${cartao('Onde os problemas se concentram', html`${mapa(abertas)}${porBairro.map(([b, n]) => barra(b, n, porBairro[0][1]))}`, 'solicitações abertas')}
<div class="pilha">
${cartao('Fila por responsável', porResponsavel.map(([r, n]) => barra(r, n, porResponsavel[0][1])), 'abertas')}
${cartao('Chegando agora', chegando.map((s) => html`<a class="linha" href="#/detalhe/${s.id}">
<span><strong>${nomeDoTipo(s.tipo)}</strong><small>${s.bairro} · ${s.registros} registros</small></span>${selo(s.situacao)}</a>`))}
</div></div>`,
};
