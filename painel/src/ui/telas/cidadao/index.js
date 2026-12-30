/** O app do cidadão: as telas seguem o desenho do app que já existe (public/). */
import { html } from '../../html.js';
import { buscarObrigatorio } from '../../../servicos/base.js';
import acoes from './acoes.js';
import inicio from './inicio.js';
import { preparar, mapear } from './mapeamento.js';
import revisao from './revisao.js';
import nova from './nova.js';
import { listaDeSolicitacoes, acompanhamento } from './solicitacoes.js';

export const PAGINAS = {
  inicio, preparar, mapear, revisao, nova, solicitacoes: listaDeSolicitacoes, solicitacao: acompanhamento,
};

export default {
  acoes,

  async carregar(ctx, [pedida, id]) {
    const todas = await ctx.repositorios.solicitacoes.listar();
    return {
      pagina: PAGINAS[pedida] ? pedida : 'inicio',
      minhas: todas.filter((s) => s.minha).sort((a, b) => b.id.localeCompare(a.id)),
      s: pedida === 'solicitacao' ? await buscarObrigatorio(ctx.repositorios.solicitacoes, id) : null,
    };
  },

  desenhar: (dados) => html`<div class="app-celular">${PAGINAS[dados.pagina](dados)}</div>`,
};
