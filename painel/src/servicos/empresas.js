import { podeExcluir, validarCadastro } from '../dominio/empresa.js';
import { anotar, estaAberta } from '../dominio/situacoes.js';
import { buscarObrigatorio } from './base.js';

export function criarServicoDeEmpresas({ empresas, solicitacoes }, hoje) {
  const evento = (texto) => ({ data: hoje(), texto, autor: 'Gestão' });
  const ordensDe = async (id) => (await solicitacoes.listar()).filter((s) => s.empresaId === id);

  async function mudar(id, mudancas, texto) {
    const atual = await buscarObrigatorio(empresas, id);
    return empresas.salvar(anotar({ ...atual, ...mudancas }, evento(texto)));
  }

  return {
    ordensAbertas: async (id) => (await ordensDe(id)).filter(estaAberta),

    async salvar(dados) {
      const erros = validarCadastro(dados);
      if (erros.length) throw new Error(erros.join(' '));
      const anterior = dados.id ? await buscarObrigatorio(empresas, dados.id) : null;
      const nova = { situacao: 'ativa', noPrazo: null, reaberto: null, historico: [], ...anterior, ...dados };
      nova.id ||= await empresas.novoId();
      return empresas.salvar(anotar(nova, evento(anterior ? 'Cadastro alterado' : 'Cadastrada')));
    },

    async suspender(id, { ate, motivo, processo }) {
      if (!ate || ate <= hoje() || !motivo?.trim()) throw new Error('Informe o motivo e uma data futura.');
      return mudar(id, { situacao: 'suspensa', suspensaAte: ate, motivo, processo }, `Suspensa: ${motivo}`);
    },

    async bloquear(id, { motivo, processo }) {
      if (!motivo?.trim()) throw new Error('Informe o motivo do bloqueio.');
      return mudar(id, { situacao: 'bloqueada', suspensaAte: null, motivo, processo }, `Bloqueada: ${motivo}`);
    },

    reativar: (id) => mudar(id, { situacao: 'ativa', suspensaAte: null, motivo: '', processo: '' }, 'Reativada'),

    async excluir(id, nomeDigitado) {
      const atual = await buscarObrigatorio(empresas, id);
      if (nomeDigitado?.trim() !== atual.nome) throw new Error('O nome digitado não confere.');
      if (!podeExcluir(atual, await ordensDe(id))) throw new Error('Empresa com histórico não pode ser excluída.');
      await empresas.excluir(id);
    },
  };
}
