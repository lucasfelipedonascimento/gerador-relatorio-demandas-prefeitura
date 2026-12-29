/** Solicitações já geradas, para guardar o protocolo e reiterar. Ficam só neste aparelho. */
const CHAVE = 'rua-em-dia:solicitacoes';

export function listarSolicitacoes() {
  try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch (_) { return []; }
}
const gravar = (lista) => localStorage.setItem(CHAVE, JSON.stringify(lista));

export const lerSolicitacao = (id) => listarSolicitacoes().find((s) => s.id === id);

/** Gerar de novo o mesmo conjunto no mesmo dia substitui a anterior, sem perder o protocolo. */
export function guardarSolicitacao(nova) {
  const lista = listarSolicitacoes();
  const igual = (s) => nova.registros.length && s.registros.join() === nova.registros.join()
    && new Date(s.quando).toDateString() === new Date(nova.quando).toDateString();
  const antiga = lista.find(igual);
  if (antiga) nova = { ...nova, id: antiga.id, protocolo: nova.protocolo || antiga.protocolo };
  gravar([nova, ...lista.filter((s) => s !== antiga)]);
}

export const salvarProtocolo = (id, protocolo) =>
  gravar(listarSolicitacoes().map((s) => (s.id === id ? { ...s, protocolo } : s)));

export const apagarSolicitacao = (id) => gravar(listarSolicitacoes().filter((s) => s.id !== id));
