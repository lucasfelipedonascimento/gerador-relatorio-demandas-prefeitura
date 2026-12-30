import { File, Paths } from 'expo-file-system';

/** Solicitações já geradas, para guardar o protocolo e reiterar. Ficam só neste aparelho. */
export type Solicitacao = {
  id: string;
  quando: number;
  protocolo: string;
  ruas: string[];
  registros: string[]; // ids; vazio quando foi preenchida sem mapear
  total: number;
  orgao?: string; // as antigas não têm: eram da prefeitura
};

const arquivo = () => new File(Paths.document, 'solicitacoes.json');

export function listarSolicitacoes(): Solicitacao[] {
  try {
    return arquivo().exists ? JSON.parse(arquivo().textSync()) : [];
  } catch {
    return [];
  }
}

function gravar(lista: Solicitacao[]) {
  const f = arquivo();
  f.create({ overwrite: true });
  f.write(JSON.stringify(lista));
}

/** Gerar de novo o mesmo conjunto no mesmo dia substitui a anterior, sem perder o protocolo. */
export function guardarSolicitacao(nova: Solicitacao) {
  const lista = listarSolicitacoes();
  const antiga = lista.find((s) => nova.registros.length && s.registros.join() === nova.registros.join()
    && new Date(s.quando).toDateString() === new Date(nova.quando).toDateString());
  if (antiga) nova = { ...nova, id: antiga.id, protocolo: nova.protocolo || antiga.protocolo };
  gravar([nova, ...lista.filter((s) => s !== antiga)]);
}

export const salvarProtocolo = (id: string, protocolo: string) =>
  gravar(listarSolicitacoes().map((s) => (s.id === id ? { ...s, protocolo } : s)));

export const apagarSolicitacao = (id: string) => gravar(listarSolicitacoes().filter((s) => s.id !== id));
