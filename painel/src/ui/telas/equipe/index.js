/** O app da equipe de rua. */
import desenhar from './desenho.js';

export default {
  desenhar,

  async carregar(ctx, [equipeId = 'asf2', paradaEscolhida]) {
    const equipes = await ctx.repositorios.equipes.listar();
    return { equipes, equipeId, paradas: await ctx.equipe.paradas(equipeId), paradaEscolhida };
  },

  acoes: {
    async iniciar(ctx, { id }) {
      await ctx.equipe.iniciar(id);
      return { aviso: 'Serviço iniciado.' };
    },
    async concluir(ctx, { id, foto, lat, lon, precisao }) {
      await ctx.equipe.concluir(id, { foto, lat, lon, precisao });
      return { aviso: 'Serviço concluído.' };
    },
    async desistir(ctx, { id, motivo }) {
      await ctx.equipe.naoFoiPossivel(id, motivo);
      return { aviso: 'Devolvido para análise.' };
    },
  },
};
