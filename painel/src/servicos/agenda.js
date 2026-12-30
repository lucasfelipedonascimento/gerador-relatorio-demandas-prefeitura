import { distanciaEmMetros } from '../dominio/geo.js';
import { podeReceberOrdens } from '../dominio/empresa.js';
import { mudarSituacao, podePassar } from '../dominio/situacoes.js';
import { somarDias } from '../dominio/datas.js';
import { buscarObrigatorio } from './base.js';

const RAIO_DE_APROVEITAMENTO = 400; // metros
export const PREVISAO_DE_CHUVA = ['2027-01-07'];

export function criarServicoDeAgenda({ solicitacoes, equipes, empresas }, hoje) {
  async function exigirEquipeLiberada(equipe) {
    if (!equipe.empresaId) return;
    const empresa = await buscarObrigatorio(empresas, equipe.empresaId);
    if (!podeReceberOrdens(empresa, hoje())) throw new Error(`${empresa.nome} não pode receber ordens agora.`);
  }

  return {
    async agendar(id, { equipeId, data }) {
      if (!equipeId || !data) throw new Error('Escolha a equipe e a data.');
      if (data < hoje()) throw new Error('A data já passou.');
      const equipe = await buscarObrigatorio(equipes, equipeId);
      await exigirEquipeLiberada(equipe);
      const atual = await buscarObrigatorio(solicitacoes, id);
      const marcada = { ...atual, equipeId, empresaId: equipe.empresaId, agendadaPara: data };
      return solicitacoes.salvar(mudarSituacao(marcada, 'agendada',
        { data: hoje(), texto: `Execução agendada · Equipe ${equipe.nome}`, autor: equipe.secretaria }));
    },

    /** Para cada equipe, os serviços de cada um dos cinco dias a partir da segunda-feira. */
    async semana(segunda) {
      const dias = Array.from({ length: 5 }, (_, i) => somarDias(segunda, i));
      const todas = await solicitacoes.listar();
      const linhas = (await equipes.listar()).map((equipe) => ({
        equipe,
        dias: dias.map((data) => todas.filter((s) => s.equipeId === equipe.id && s.agendadaPara === data
          && ['agendada', 'emExecucao'].includes(s.situacao))),
      }));
      return { dias, linhas };
    },

    /** Buracos e afins ainda sem data perto de onde a equipe já vai estar. */
    async aproveitarViagem(equipeId, data) {
      const todas = await solicitacoes.listar();
      const rota = todas.filter((s) => s.equipeId === equipeId && s.agendadaPara === data);
      return todas.filter((s) => s.situacao !== 'agendada' && podePassar(s.situacao, 'agendada')
        && rota.some((r) => r.tipo === s.tipo && distanciaEmMetros(r, s) <= RAIO_DE_APROVEITAMENTO));
    },
  };
}
