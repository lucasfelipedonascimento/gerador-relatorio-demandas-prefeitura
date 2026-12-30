import { validarEvidencia } from '../dominio/evidencia.js';
import { mudarSituacao } from '../dominio/situacoes.js';
import { somarMeses } from '../dominio/datas.js';
import { buscarObrigatorio } from './base.js';

const GARANTIA_PADRAO_EM_MESES = 6;

export function criarServicoDaEquipe({ solicitacoes, empresas }, hoje) {
  const evento = (texto) => ({ data: hoje(), texto, autor: 'Equipe de rua' });

  async function garantiaAte(empresaId) {
    const empresa = empresaId ? await empresas.obter(empresaId) : null;
    return somarMeses(hoje(), Number(empresa?.garantiaMeses ?? GARANTIA_PADRAO_EM_MESES));
  }

  return {
    async paradas(equipeId) {
      const todas = await solicitacoes.listar();
      return todas
        .filter((s) => s.equipeId === equipeId && ['agendada', 'emExecucao'].includes(s.situacao))
        .sort((a, b) => a.agendadaPara.localeCompare(b.agendadaPara) || a.id.localeCompare(b.id));
    },

    async iniciar(id) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      return solicitacoes.salvar(mudarSituacao(atual, 'emExecucao', evento('Serviço iniciado')));
    },

    async concluir(id, evidencia) {
      const atual = await buscarObrigatorio(solicitacoes, id);
      const erro = validarEvidencia(atual, evidencia);
      if (erro) throw new Error(erro);
      const pronta = { ...atual, evidencia, concluidaEm: hoje(), garantiaAte: await garantiaAte(atual.empresaId) };
      return solicitacoes.salvar(mudarSituacao(pronta, 'concluida', evento('Serviço concluído, com foto no local')));
    },

    async naoFoiPossivel(id, motivo) {
      if (!motivo?.trim()) throw new Error('Diga o motivo.');
      const atual = await buscarObrigatorio(solicitacoes, id);
      return solicitacoes.salvar(mudarSituacao(atual, 'emAnalise', evento(`Não foi possível fazer: ${motivo.trim()}`)));
    },
  };
}
