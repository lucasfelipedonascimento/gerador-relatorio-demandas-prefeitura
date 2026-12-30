import { html } from '../html.js';
import { botao, cabecalho, cartao, numero, tabela } from '../componentes.js';
import { contarPor } from '../../servicos/indicadores.js';
import { nomeDoTipo } from '../../dominio/tipos.js';

const recusadas = async (ctx) => (await ctx.repositorios.solicitacoes.listar()).filter((s) => s.situacao === 'naoSeraFeita');

export default {
  async carregar(ctx) {
    return { lista: await recusadas(ctx) };
  },

  desenhar: ({ lista }) => html`
${cabecalho('Não serão feitas pela Prefeitura', 'Nenhuma solicitação some: toda recusa tem motivo e diz a quem procurar', botao('Exportar CSV', 'exportar'))}
<div class="numeros">${Object.entries(contarPor(lista, (s) => s.destino)).map(([destino, n]) => numero(n, destino))}</div>
${cartao('Encaminhamentos', tabela(['Solicitação', 'Motivo', 'Encaminhada a', 'Cidadão'], lista.slice(0, 15).map((s) => [
    html`<a href="#/detalhe/${s.id}">${nomeDoTipo(s.tipo)} · ${s.rua}</a>`, s.motivoRecusa, s.destino,
    s.avisado === false ? botao('Avisar', 'avisar', { id: s.id }) : 'Avisado'])), `${lista.length} no total`)}`,

  acoes: {
    async avisar(ctx, { id }) {
      await ctx.triagem.avisarCidadao(id);
      return { aviso: 'Aviso enviado.' };
    },
    async exportar(ctx) {
      const linhas = (await recusadas(ctx)).map((s) => [s.id, nomeDoTipo(s.tipo), s.rua, s.motivoRecusa, s.destino]);
      return { arquivo: { nome: 'nao-serao-feitas.csv', linhas: [['Protocolo', 'Tipo', 'Rua', 'Motivo', 'Destino'], ...linhas] } };
    },
  },
};
