import { emGarantia, encontrarRetornos } from '../dominio/garantia.js';
import { anotar } from '../dominio/situacoes.js';
import { buscarObrigatorio } from './base.js';

export function criarServicoDeGarantia({ solicitacoes }, hoje) {
  async function atualizar(id, mudancas, texto) {
    const atual = await buscarObrigatorio(solicitacoes, id);
    const evento = { data: hoje(), texto, autor: 'Fiscalização' };
    return solicitacoes.salvar(anotar({ ...atual, ...mudancas(atual) }, evento));
  }

  return {
    async painel() {
      const todas = await solicitacoes.listar();
      return {
        acompanhados: todas.filter((s) => emGarantia(s, hoje())).length,
        retornos: encontrarRetornos(todas, hoje()),
      };
    },

    notificar: (idServico) => atualizar(idServico, () => ({ notificada: true }), 'Empresa notificada para refazer'),

    dispensar: (idServico, idNovo) => atualizar(idServico,
      (s) => ({ garantiaDispensada: [...(s.garantiaDispensada ?? []), idNovo] }),
      `Registro ${idNovo} não é o mesmo defeito`),
  };
}
