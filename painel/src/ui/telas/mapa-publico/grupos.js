/** As três respostas que o morador procura: já viram? vão fazer? fizeram? */
export const GRUPOS = {
  aguardando: { nome: 'Aguardando', situacoes: ['recebida', 'emAnalise', 'emLicitacao'] },
  agendadas: { nome: 'Com data marcada', situacoes: ['agendada', 'emExecucao'] },
  resolvidas: { nome: 'Resolvidas', situacoes: ['concluida'] },
};

export const grupoDe = ({ situacao }) => Object.keys(GRUPOS).find((id) => GRUPOS[id].situacoes.includes(situacao));

export const enderecoDoMapa = (bairro, filtro, id = '') => `#/mapa/${[bairro, filtro, id].filter(Boolean).map(encodeURIComponent).join('/')}`;
