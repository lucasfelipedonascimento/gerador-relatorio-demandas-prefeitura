import { html } from '../html.js';
import { botao, cabecalho, cartao, escolha, formulario, link, selo } from '../componentes.js';
import { fotoDeExemplo } from '../ilustracoes.js';
import { NOMES_DE_PRIORIDADE } from '../../dominio/prioridade.js';
import { BAIRROS, ehDaPrefeitura, nomeDoTipo } from '../../dominio/tipos.js';

const linha = (selecionada) => (s) => html`
<a class="linha caixa ${s.id === selecionada ? 'atual' : ''}" href="#/triagem/${s.id}">
<span><strong>${nomeDoTipo(s.tipo)}</strong><small>${s.rua} · ${s.bairro}</small><small>${s.registros} registro(s) no mesmo ponto</small></span>
<span class="direita"><strong>${NOMES_DE_PRIORIDADE[s.prioridade]}</strong><small>${s.responsavel}</small></span></a>`;

function detalheRapido(s, outras) {
  const acoes = ehDaPrefeitura(s.responsavel)
    ? [botao('Aceitar e encaminhar', 'aceitar', { id: s.id }, 'primario'), botao('Pedir vistoria', 'vistoria', { id: s.id })]
    : [];
  return cartao(nomeDoTipo(s.tipo), html`${fotoDeExemplo(nomeDoTipo(s.tipo))}
<p>${selo(s.situacao)} ${s.registros} registro(s) · ${s.rua}</p>
<p class="destaque">Sugestão do sistema: ${s.responsavel}, prioridade ${NOMES_DE_PRIORIDADE[s.prioridade].toLowerCase()}. Quem decide é o atendente.</p>
<div class="botoes">${acoes}${link('Ver detalhe', `#/detalhe/${s.id}`)}${link('Não é nossa responsabilidade', `#/detalhe/${s.id}/recusar`, 'botao perigo')}</div>
${outras.length ? formulario('unir', { id: s.id }, escolha('Unir com outra', 'principal',
    outras.map((o) => [o.id, `${o.id} · ${nomeDoTipo(o.tipo)} · ${o.rua}`])), 'Unir') : ''}`, s.id);
}

export default {
  async carregar(ctx, [id], filtros) {
    const caixa = await ctx.triagem.caixaDeEntrada(filtros.bairro);
    return { caixa, atual: caixa.find((s) => s.id === id) ?? caixa[0], bairro: filtros.bairro ?? '' };
  },

  desenhar: ({ caixa, atual, bairro }) => html`
${cabecalho('Triagem', `${caixa.length} recebidas do aplicativo · repetidas já agrupadas`,
    escolha('Bairro', 'bairro', [['', 'Todos os bairros'], ...BAIRROS.map((b) => [b, b])], bairro))}
<div class="colunas">
${cartao('Caixa de entrada', caixa.length ? caixa.slice(0, 12).map(linha(atual.id)) : html`<p class="suave">Nada para triar.</p>`, 'ordenada por prioridade')}
${atual ? detalheRapido(atual, caixa.filter((o) => o.id !== atual.id && o.tipo === atual.tipo).slice(0, 10)) : ''}
</div>`,

  acoes: {
    async aceitar(ctx, { id }) {
      await ctx.triagem.aceitar(id);
      return { aviso: 'Solicitação encaminhada.', ir: '#/triagem' };
    },
    async vistoria(ctx, { id }) {
      await ctx.triagem.pedirVistoria(id);
      return { aviso: 'Vistoria pedida.', ir: '#/triagem' };
    },
    async unir(ctx, { id, principal }) {
      await ctx.triagem.unir(id, principal);
      return { aviso: 'Chamados unidos.', ir: `#/triagem/${principal}` };
    },
  },
};
