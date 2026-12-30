/** O caminho de uma solicitação e as passagens permitidas. */
export const SITUACOES = {
  recebida: 'Recebida',
  emAnalise: 'Em análise',
  emLicitacao: 'Em licitação',
  agendada: 'Agendada',
  emExecucao: 'Em execução',
  concluida: 'Concluída',
  naoSeraFeita: 'Não será feita',
  unida: 'Unida a outra',
};

const PASSAGENS = {
  recebida: ['emAnalise', 'emLicitacao', 'agendada', 'naoSeraFeita', 'unida'],
  emAnalise: ['emLicitacao', 'agendada', 'naoSeraFeita'],
  emLicitacao: ['agendada', 'naoSeraFeita'],
  agendada: ['emExecucao', 'agendada', 'emAnalise'],
  emExecucao: ['concluida', 'emAnalise'],
  concluida: ['emAnalise'],
  naoSeraFeita: [],
  unida: [],
};

export const podePassar = (de, para) => PASSAGENS[de]?.includes(para) ?? false;
export const estaAberta = ({ situacao }) => !['concluida', 'naoSeraFeita', 'unida'].includes(situacao);

/** Devolve uma cópia na nova situação, com a passagem anotada no histórico. */
export function mudarSituacao(solicitacao, situacao, { data, texto, autor }) {
  if (!podePassar(solicitacao.situacao, situacao)) {
    throw new Error(`Não dá para passar de "${SITUACOES[solicitacao.situacao]}" para "${SITUACOES[situacao]}".`);
  }
  return anotar({ ...solicitacao, situacao }, { data, texto, autor });
}

export const anotar = (registro, evento) => ({ ...registro, historico: [...(registro.historico ?? []), evento] });
