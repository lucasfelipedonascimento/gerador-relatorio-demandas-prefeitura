/** Mapa público: o que já foi registrado em cada bairro, sem mostrar quem registrou. */
import { compararPorPrioridade } from '../../../dominio/prioridade.js';
import { BAIRROS } from '../../../dominio/tipos.js';
import { GRUPOS, grupoDe } from './grupos.js';
import desenhar from './desenho.js';

const DESTACADAS = 8;

// Urgência só faz sentido no que ainda falta fazer: as resolvidas vão para o fim.
const abertasPrimeiro = (a, b) => (grupoDe(a) === 'resolvidas') - (grupoDe(b) === 'resolvidas') || compararPorPrioridade(a, b);

export default {
  desenhar,

  async carregar(ctx, [bairroPedido, filtroPedido, id]) {
    const bairro = BAIRROS.includes(bairroPedido) ? bairroPedido : BAIRROS[0];
    const filtro = GRUPOS[filtroPedido] ? filtroPedido : 'todas';
    const doBairro = (await ctx.repositorios.solicitacoes.listar()).filter((s) => s.bairro === bairro && grupoDe(s));
    const visiveis = doBairro.filter((s) => filtro === 'todas' || grupoDe(s) === filtro).sort(abertasPrimeiro);
    const escolhida = visiveis.find((s) => s.id === id);
    // A escolhida no mapa sobe para o começo da lista.
    const destacadas = [...(escolhida ? [escolhida] : []), ...visiveis.filter((s) => s !== escolhida)].slice(0, DESTACADAS);
    return { bairro, filtro, doBairro, visiveis, destacadas, escolhida };
  },

  acoes: {
    async apoiar(ctx, { id }) {
      await ctx.cidadao.apoiar(id);
      return { aviso: 'Seu registro foi somado.' };
    },
  },
};
