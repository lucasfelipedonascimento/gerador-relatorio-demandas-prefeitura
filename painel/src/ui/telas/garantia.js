import { html } from '../html.js';
import { botao, cabecalho, cartao, numero, tabela } from '../componentes.js';
import { formatarData } from '../../dominio/datas.js';
import { nomeDoTipo } from '../../dominio/tipos.js';

export default {
  async carregar(ctx) {
    const empresas = await ctx.repositorios.empresas.listar();
    return { ...(await ctx.garantia.painel()), empresas: new Map(empresas.map((e) => [e.id, e])) };
  },

  desenhar: ({ acompanhados, retornos, empresas }) => html`
${cabecalho('Garantia das obras', 'Problemas que voltaram no mesmo ponto antes de a garantia vencer')}
<div class="numeros">${numero(acompanhados, 'Serviços em garantia', 'acompanhados pelo sistema')}
${numero(retornos.length, 'Voltaram', 'esperando conferência', 'naoSeraFeita')}
${numero(retornos.filter((r) => r.servico.notificada).length, 'Em refazimento', 'sem custo novo', 'concluida')}</div>
${cartao('Voltaram na garantia', tabela(['Ponto', 'Empresa', 'Concluído em', 'Garantia até', 'O que fazer'],
    retornos.map(({ servico, novo }) => [
      html`<a href="#/detalhe/${novo.id}">${nomeDoTipo(servico.tipo)} · ${servico.rua}</a><small>${novo.registros} registro(s) novo(s)</small>`,
      empresas.get(servico.empresaId)?.nome ?? 'Equipe própria',
      formatarData(servico.concluidaEm), formatarData(servico.garantiaAte),
      html`${servico.notificada ? html`<span class="selo">Empresa notificada</span>` : botao('Notificar empresa', 'notificar', { id: servico.id }, 'primario')}
${botao('Não é o mesmo defeito', 'dispensar', { id: servico.id, novo: novo.id })}`,
    ]), 'Nenhum serviço voltou.'), 'o sistema aponta, a fiscalização confirma')}`,

  acoes: {
    async notificar(ctx, { id }) {
      await ctx.garantia.notificar(id);
      return { aviso: 'Notificação registrada.' };
    },
    async dispensar(ctx, { id, novo }) {
      await ctx.garantia.dispensar(id, novo);
      return { aviso: 'Registro separado do serviço anterior.' };
    },
  },
};
