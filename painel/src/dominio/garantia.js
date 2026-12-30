import { distanciaEmMetros } from './geo.js';
import { estaAberta } from './situacoes.js';

export const RAIO_DO_MESMO_DEFEITO = 15; // metros

function voltouNaGarantia(servico, novo) {
  return estaAberta(novo)
    && novo.tipo === servico.tipo
    && novo.criadaEm > servico.concluidaEm
    && novo.criadaEm <= servico.garantiaAte
    && !servico.garantiaDispensada?.includes(novo.id)
    && distanciaEmMetros(servico, novo) <= RAIO_DO_MESMO_DEFEITO;
}

export const emGarantia = (solicitacao, hoje) =>
  solicitacao.situacao === 'concluida' && solicitacao.garantiaAte >= hoje;

/** Pares { servico, novo }: um defeito registrado de novo sobre um serviço ainda em garantia. */
export function encontrarRetornos(solicitacoes, hoje) {
  return solicitacoes
    .filter((s) => emGarantia(s, hoje))
    .flatMap((servico) => solicitacoes
      .filter((novo) => voltouNaGarantia(servico, novo))
      .map((novo) => ({ servico, novo })));
}
