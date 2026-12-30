import { compararPorPrioridade, sugerirPrioridade } from '../dominio/prioridade.js';
import { anotar, mudarSituacao } from '../dominio/situacoes.js';
import { ehDaPrefeitura } from '../dominio/tipos.js';
import { buscarObrigatorio } from './base.js';

export function criarServicoDeTriagem({ solicitacoes }, hoje) {
  const evento = (texto) => ({ data: hoje(), texto, autor: 'Atendente da triagem' });

  async function passar(id, situacao, texto, extra = {}) {
    const atual = await buscarObrigatorio(solicitacoes, id);
    return solicitacoes.salvar(mudarSituacao({ ...atual, ...extra }, situacao, evento(texto)));
  }

  return {
    async caixaDeEntrada(bairro) {
      const todas = await solicitacoes.listar();
      return todas
        .filter((s) => s.situacao === 'recebida' && (!bairro || s.bairro === bairro))
        .sort(compararPorPrioridade);
    },

    async aceitar(id) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      if (!ehDaPrefeitura(atual.responsavel)) {
        throw new Error(`Este problema é da ${atual.responsavel}. Use "Não é nossa responsabilidade".`);
      }
      return passar(id, 'emAnalise', `Encaminhada à ${atual.responsavel}`);
    },

    pedirVistoria: (id) => passar(id, 'emAnalise', 'Vistoria pedida'),

    async recusar(id, { destino, motivo }) {
      if (!destino || !motivo?.trim()) throw new Error('Toda recusa precisa de destino e motivo.');
      return passar(id, 'naoSeraFeita', `Encaminhada a ${destino}: ${motivo.trim()}`,
        { destino, motivoRecusa: motivo.trim(), avisado: false });
    },

    async avisarCidadao(id) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      return solicitacoes.salvar(anotar({ ...atual, avisado: true }, evento('Aviso enviado ao cidadão')));
    },

    /** Junta os registros de um chamado repetido em outro. */
    async unir(idRepetida, idPrincipal) {
      if (idRepetida === idPrincipal) throw new Error('Escolha outro chamado.');
      const repetida = await buscarObrigatorio(solicitacoes, idRepetida);
      const principal = await buscarObrigatorio(solicitacoes, idPrincipal);
      await passar(idRepetida, 'unida', `Unida a ${idPrincipal}`, { unidaA: idPrincipal });
      const registros = principal.registros + repetida.registros;
      const somada = { ...principal, registros, minha: principal.minha || repetida.minha };
      somada.prioridade = sugerirPrioridade(somada);
      return solicitacoes.salvar(anotar(somada, evento(`Recebeu os registros de ${idRepetida}`)));
    },
  };
}
