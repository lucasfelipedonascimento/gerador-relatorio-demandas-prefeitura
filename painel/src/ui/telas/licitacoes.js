import { html } from '../html.js';
import { cabecalho, campo, cartao, formulario, tabela } from '../componentes.js';
import { contarPor } from '../../servicos/indicadores.js';

export default {
  async carregar(ctx) {
    const todas = await ctx.repositorios.solicitacoes.listar();
    const esperando = todas.filter((s) => s.situacao === 'emLicitacao');
    return {
      processos: await ctx.repositorios.licitacoes.listar(),
      porProcesso: contarPor(esperando, (s) => s.licitacaoId),
      total: esperando.length,
    };
  },

  desenhar: ({ processos, porProcesso, total }) => html`
${cabecalho('Licitações e contratos', `${total} solicitações aguardando contratação`)}
${cartao('Processos em andamento', tabela(['Objeto', 'Processo', 'Etapa', 'Aguardando', 'Previsão'],
    processos.map((p) => [p.objeto, p.processo, p.etapa, porProcesso[p.id] ?? 0, p.previsao])))}
${cartao('Novo processo', formulario('novoProcesso', {}, html`${campo('Objeto', 'objeto', { obrigatorio: true })}
${campo('Número do processo', 'processo', { obrigatorio: true })}${campo('Previsão', 'previsao')}`, 'Cadastrar'))}`,

  acoes: {
    async novoProcesso(ctx, { objeto, processo, previsao }) {
      const { licitacoes } = ctx.repositorios;
      await licitacoes.salvar({ id: await licitacoes.novoId(), objeto, processo, previsao: previsao || 'sem previsão', etapa: 'Termo de referência' });
      return { aviso: 'Processo cadastrado.' };
    },
  },
};
