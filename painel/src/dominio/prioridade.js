const PESOS = { alta: 0, media: 1, baixa: 2 };
const TIPOS_DE_RISCO = ['buraco', 'bueiro', 'fiacao', 'semaforo'];

export const NOMES_DE_PRIORIDADE = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };

/** Sugestão do sistema. Quem decide é o atendente. */
export function sugerirPrioridade({ tipo, registros }) {
  const risco = TIPOS_DE_RISCO.includes(tipo);
  if (registros >= 5 || (risco && registros >= 3)) return 'alta';
  if (risco || registros >= 3) return 'media';
  return 'baixa';
}

export const compararPorPrioridade = (a, b) =>
  PESOS[a.prioridade] - PESOS[b.prioridade] || b.registros - a.registros;
