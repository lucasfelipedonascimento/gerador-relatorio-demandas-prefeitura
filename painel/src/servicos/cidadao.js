import { distanciaEmMetros } from '../dominio/geo.js';
import { sugerirPrioridade } from '../dominio/prioridade.js';
import { responsavelPeloTipo } from '../dominio/tipos.js';
import { anotar, estaAberta, mudarSituacao } from '../dominio/situacoes.js';
import { buscarObrigatorio } from './base.js';

const RAIO_DE_AGRUPAMENTO = 20; // metros

export function criarServicoDoCidadao({ solicitacoes }, hoje) {
  const evento = (texto) => ({ data: hoje(), texto, autor: 'Cidadão' });

  async function somarRegistro(existente) {
    const registros = existente.registros + 1;
    const atualizada = { ...existente, registros, minha: true, prioridade: sugerirPrioridade({ ...existente, registros }) };
    return solicitacoes.salvar(anotar(atualizada, evento('Outro cidadão confirmou o problema')));
  }

  return {
    /** Um problema já aberto no mesmo ponto ganha um registro em vez de virar outro chamado. */
    async registrar({ tipo, rua, bairro, lat, lon, descricao, foto, solicitante }) {
      if (!tipo || !rua?.trim() || !bairro) throw new Error('Informe o problema, a rua e o bairro.');
      const todas = await solicitacoes.listar();
      const vizinha = todas.find((s) => estaAberta(s) && s.tipo === tipo && s.rua === rua.trim()
        && distanciaEmMetros(s, { lat, lon }) <= RAIO_DE_AGRUPAMENTO);
      if (vizinha) return somarRegistro(vizinha);
      return solicitacoes.salvar({
        id: await solicitacoes.novoId(),
        tipo, bairro, lat, lon, rua: rua.trim(), minha: true, registros: 1, criadaEm: hoje(), situacao: 'recebida',
        responsavel: responsavelPeloTipo(tipo), prioridade: sugerirPrioridade({ tipo, registros: 1 }),
        historico: [evento('Recebida pelo aplicativo')],
        descricao: descricao?.trim() ?? '', foto: foto ?? null, solicitante: solicitante ?? null,
      });
    },

    async apoiar(id) {
      return somarRegistro(await buscarObrigatorio(solicitacoes, id));
    },

    async confirmarConclusao(id) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      if (atual.situacao !== 'concluida') throw new Error('O serviço ainda não foi concluído.');
      return solicitacoes.salvar(anotar({ ...atual, confirmada: true }, evento('Confirmou que o serviço foi feito')));
    },

    async reabrir(id) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      return solicitacoes.salvar(mudarSituacao({ ...atual, confirmada: false }, 'emAnalise', evento('Reabriu: o problema continua')));
    },
  };
}
