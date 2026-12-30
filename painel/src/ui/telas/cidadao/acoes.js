import { PONTOS, ACHADOS } from './locais.js';

export default {
  async enviar(ctx, { tipo, rua, bairro, nome, cpf, whatsapp, descricao, imagem }) {
    const [lat, lon] = PONTOS[bairro];
    const solicitante = { nome, cpf, whatsapp };
    const nova = await ctx.cidadao.registrar({ tipo, rua, bairro, lat, lon, descricao, foto: imagem, solicitante });
    return { aviso: `Enviada: ${nova.id}`, ir: `#/cidadao/solicitacao/${nova.id}` };
  },

  async enviarMapeamento(ctx, marcados) {
    const escolhidos = ACHADOS.filter((a) => marcados[a.chave]);
    if (!escolhidos.length) throw new Error('Marque ao menos um problema.');
    for (const { chave, ...achado } of escolhidos) await ctx.cidadao.registrar(achado);
    return { aviso: `${escolhidos.length} problema(s) enviado(s).`, ir: '#/cidadao/solicitacoes' };
  },

  async confirmar(ctx, { id }) {
    await ctx.cidadao.confirmarConclusao(id);
    return { aviso: 'Obrigado por confirmar.' };
  },

  async reabrir(ctx, { id }) {
    await ctx.cidadao.reabrir(id);
    return { aviso: 'Solicitação reaberta.' };
  },
};
