import { html } from '../html.js';
import { botao, cabecalho, campo, cartao, formulario, link, numero, tabela } from '../componentes.js';
import { SITUACOES_DE_EMPRESA } from '../../dominio/empresa.js';
import { formatarData } from '../../dominio/datas.js';

const porcento = (valor) => (valor == null ? '—' : `${valor}%`);

function gestao(e, ordens) {
  const id = { id: e.id };
  return cartao(e.nome, html`<p>${SITUACOES_DE_EMPRESA[e.situacao]}${e.motivo ? ` · ${e.motivo}` : ''} · ${ordens} ordem(ns) aberta(s)</p>
<div class="botoes">${link('Editar', `#/empresa/${e.id}`)}${e.situacao !== 'ativa' ? botao('Reativar', 'reativar', id, 'primario') : ''}</div>
<details><summary>Suspender</summary>${formulario('suspender', id, html`${campo('Suspensa até', 'ate', { tipo: 'date', obrigatorio: true })}
${campo('Motivo', 'motivo', { obrigatorio: true })}${campo('Processo administrativo', 'processo')}`, 'Confirmar suspensão')}</details>
<details><summary>Bloquear</summary>${formulario('bloquear', id, html`${campo('Motivo', 'motivo', { obrigatorio: true })}
${campo('Processo administrativo', 'processo')}`, 'Confirmar bloqueio')}</details>
<details><summary>Excluir</summary><p class="suave">Só sem contrato nem ordem de serviço. Não dá para desfazer.</p>
${formulario('excluir', id, campo(`Digite "${e.nome}"`, 'nome', { obrigatorio: true }), 'Excluir definitivamente')}</details>
${tabela(['Data', 'Registro', 'Por'], [...e.historico].reverse().map((h) => [formatarData(h.data), h.texto, h.autor]))}`, e.cnpj);
}

export default {
  async carregar(ctx, [id]) {
    const lista = await ctx.repositorios.empresas.listar();
    const atual = lista.find((e) => e.id === id) ?? lista[0];
    return { lista, atual, ordens: atual ? (await ctx.empresas.ordensAbertas(atual.id)).length : 0 };
  },

  desenhar: ({ lista, atual, ordens }) => {
    const quantas = (situacao) => lista.filter((e) => e.situacao === situacao).length;
    return html`
${cabecalho('Empresas', 'Quem executa os serviços, com contratos e histórico',
      html`${botao('Exportar CSV', 'exportar')}${link('Adicionar empresa', '#/empresa/nova', 'botao primario')}`)}
<div class="numeros">${numero(quantas('ativa'), 'Ativas', 'podem receber ordens', 'concluida')}${numero(quantas('suspensa'), 'Suspensas', 'por prazo definido', 'agendada')}
${numero(quantas('bloqueada'), 'Bloqueadas', 'sem data para voltar', 'naoSeraFeita')}</div>
<div class="colunas">${cartao('Cadastro', tabela(['Empresa', 'Serviços', 'No prazo', 'Reaberto', 'Situação'], lista.map((e) => [
      html`<a href="#/empresas/${e.id}">${e.nome}</a><small>${e.contrato || 'sem contrato'}</small>`, e.servicos.join(', '),
      porcento(e.noPrazo), porcento(e.reaberto), SITUACOES_DE_EMPRESA[e.situacao]])), 'dados fictícios')}
${atual ? gestao(atual, ordens) : ''}</div>`;
  },

  acoes: {
    async suspender(ctx, { id, ...dados }) {
      await ctx.empresas.suspender(id, dados);
      return { aviso: 'Empresa suspensa.' };
    },
    async bloquear(ctx, { id, ...dados }) {
      await ctx.empresas.bloquear(id, dados);
      return { aviso: 'Empresa bloqueada.' };
    },
    async reativar(ctx, { id }) {
      await ctx.empresas.reativar(id);
      return { aviso: 'Empresa reativada.' };
    },
    async excluir(ctx, { id, nome }) {
      await ctx.empresas.excluir(id, nome);
      return { aviso: 'Cadastro excluído.', ir: '#/empresas' };
    },
    async exportar(ctx) {
      const lista = await ctx.repositorios.empresas.listar();
      return { arquivo: { nome: 'empresas.csv', linhas: [['Empresa', 'CNPJ', 'Contrato', 'Situação'],
        ...lista.map((e) => [e.nome, e.cnpj, e.contrato, SITUACOES_DE_EMPRESA[e.situacao]])] } };
    },
  },
};
