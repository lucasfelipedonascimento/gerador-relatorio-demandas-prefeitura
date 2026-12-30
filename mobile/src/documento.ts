import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import Mapeamento, { type Registro } from '../modules/mapeamento';
import { data, legenda, textoDemanda, textoGravidade, TIPOS, tudo } from './dados';
import type { Orgao } from './orgaos';

const LIMITE_ENVIO = 4_000_000; // a Vercel aceita cerca de 4,5 MB por requisição
const PRESETS = [[1000, 0.6], [800, 0.5], [640, 0.42], [480, 0.42], [400, 0.38]];
const FOTOS_POR_PEDIDO = 10; // acima disso, Word e PDF vêm em pedidos separados

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const PUBLICADO = 'https://gerador-relatorio-demandas-prefeitu-opal.vercel.app';

/** Sempre o publicado. Em desenvolvimento: `python dev.py --app` no mesmo computador do Expo. */
function servidor() {
  const definido = process.env.EXPO_PUBLIC_API_URL;
  if (definido) return definido.replace(/\/$/, '');
  const computador = __DEV__ ? Constants.expoConfig?.hostUri?.split(':')[0] : undefined;
  return computador ? `http://${computador}:5000` : PUBLICADO;
}

export type Solicitante = {
  solicitante: 'cidadao' | 'conselheiro';
  regiao: string;
  nome: string;
  cpf: string;
  telefone: string;
  cep: string;
  endereco: string;
  bairro: string;
};

export type Documento = {
  titulo: string;
  orgao: Orgao;
  total: number; // problemas; 0 quando preenchido sem mapear
  pdf: File;
  docx: File;
  previa: { solicitante: string; nome: string; demanda: string; fotos: string[] };
};

/** O que entra no documento: registros do mapeamento ou fotos e texto escolhidos à mão. */
export type Conteudo = { itens: Registro[] } | { fotos: string[]; demanda: string };

/** Foto da galeria: gira conforme a câmera, reduz e borra os rostos. */
export async function semRostos(uri: string) {
  const reduzida = await reduzir(uri, 1600, 0.85);
  return Mapeamento.borrarRostos(reduzida.uri);
}

async function reduzir(uri: string, maximo: number, qualidade: number) {
  const contexto = ImageManipulator.manipulate(uri);
  let imagem = await contexto.renderAsync();
  if (Math.max(imagem.width, imagem.height) > maximo) {
    contexto.resize(imagem.width >= imagem.height ? { width: maximo } : { height: maximo });
    imagem = await contexto.renderAsync();
  }
  const salva = await imagem.saveAsync({ compress: qualidade, format: SaveFormat.JPEG });
  return new File(salva.uri);
}

/** As fotos e o print, comprimidos o bastante para caber no limite de envio. */
async function prepararImagens(fotos: string[], print: string | null) {
  let prontas = fotos.map((f) => new File(f));
  let app = print ? await reduzir(print, 1280, 0.72) : null;
  const peso = () => prontas.reduce((s, f) => s + f.size, app?.size ?? 0);
  for (const [px, q] of PRESETS) {
    if (peso() <= LIMITE_ENVIO) return { prontas, app };
    prontas = [];
    for (const f of fotos) prontas.push(await reduzir(f, px, q));
    app = print ? await reduzir(print, px, q) : null;
  }
  if (peso() <= LIMITE_ENVIO) return { prontas, app };
  throw new Error('As fotos ficaram grandes demais. Gere documentos separados ou desmarque algumas.');
}

function gravar(arquivo: { filename: string; base64: string }, sufixo: string) {
  const pasta = new Directory(Paths.cache, 'documentos');
  pasta.create({ idempotent: true });
  const destino = new File(pasta, arquivo.filename.replace(/(\.\w+)$/, `${sufixo}$1`));
  destino.create({ overwrite: true });
  destino.write(arquivo.base64, { encoding: 'base64' });
  return destino;
}

export async function gerarDocumento(
  titulo: string,
  conteudo: Conteudo,
  quem: Solicitante,
  extras: { abertura: string; protocolo: string; print: string | null },
  orgao: Orgao,
): Promise<Documento> {
  const url = `${servidor()}/api/gerar`;
  const itens = 'itens' in conteudo ? conteudo.itens : null;
  // uma entrada por foto; `problema` diz quais são do mesmo
  const entradas = 'itens' in conteudo ? conteudo.itens.flatMap((r, problema) => tudo(r).map((f) => ({ r, f, problema }))) : [];
  const fotos = 'itens' in conteudo ? entradas.map((e) => e.f.foto) : conteudo.fotos;
  const demanda = 'itens' in conteudo ? textoDemanda(extras.abertura, conteudo.itens) : conteudo.demanda.trim();
  const { prontas, app } = await prepararImagens(fotos, extras.print);
  // um envio novo por pedido
  const envio = (formato: string) => {
    const fd = new FormData();
    for (const [campo, valor] of Object.entries(quem)) fd.append(campo, valor);
    fd.append('protocolo', extras.protocolo);
    fd.append('orgao', orgao);
    fd.append('demanda', demanda);
    prontas.forEach((f, i) => {
      fd.append('fotos', f as unknown as Blob);
      fd.append('legendas', itens ? legenda(entradas[i].r, i) : '');
    });
    if (app) fd.append('print', app as unknown as Blob);
    if (itens) {
      fd.append('mapeado', '1');
      // os registros em campos separados, para o servidor montar o resumo e os cartões
      fd.append('abertura', extras.abertura.trim());
      fd.append('ocorrencias', JSON.stringify(entradas.map(({ r, f, problema }) => ({
        problema,
        tipo: TIPOS[r.tipo].nome, rua: r.rua, numero: r.numero || '', bairro: r.bairro, cep: r.cep,
        quando: data(f.quando), anterior: r.antes ? data(r.antes) : '', lat: r.lat, lon: r.lon, obs: r.obs, gravidade: textoGravidade(r),
      }))));
    }
    fd.append('formato', formato);
    return fd;
  };

  // com muitas fotos, um pedido por formato para a resposta caber no limite do servidor
  const json = {} as Record<'pdf' | 'docx', { filename: string; base64: string }>;
  for (const formato of prontas.length > FOTOS_POR_PEDIDO ? ['docx', 'pdf'] : ['']) {
    let resposta: Response;
    try {
      resposta = await fetch(url, { method: 'POST', body: envio(formato) });
    } catch (e) {
      console.warn(e);
      throw new Error(`Não foi possível falar com o servidor (${url}). Os registros continuam salvos.`);
    }
    const parte = await resposta.json().catch(() => null);
    if (!resposta.ok || !parte) {
      throw new Error(
        parte?.errors ? Object.values(parte.errors).join(' ') : parte?.error ?? `O servidor respondeu ${resposta.status}.`,
      );
    }
    Object.assign(json, parte);
  }
  const sufixo = `_${titulo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 64).replace(/_+$/, '')}`;
  return {
    titulo,
    orgao,
    total: itens?.length ?? 0,
    pdf: gravar(json.pdf, sufixo),
    docx: gravar(json.docx, sufixo),
    previa: {
      solicitante: quem.solicitante === 'cidadao' ? 'Cidadão(ã)' : `Conselheiro de Participação Popular, ${quem.regiao}`,
      nome: quem.nome.trim(),
      demanda,
      fotos: fotos.slice(0, 2),
    },
  };
}

/** Copia para uma pasta escolhida pelo usuário (Downloads, Documentos…). */
export async function salvarEmPasta(documento: Documento) {
  const pasta = await Directory.pickDirectoryAsync();
  for (const [arquivo, tipo] of [[documento.pdf, 'application/pdf'], [documento.docx, DOCX]] as const) {
    pasta.createFile(arquivo.name, tipo).write(await arquivo.bytes());
  }
}

export { DOCX };

// ---------- "Lembrar meus dados" ----------
const guardados = () => new File(Paths.document, 'solicitante.json');

export function lembrados(): Solicitante | null {
  try {
    return guardados().exists ? JSON.parse(guardados().textSync()) : null;
  } catch {
    return null;
  }
}

export function lembrar(quem: Solicitante | null) {
  const arquivo = guardados();
  if (!quem) {
    if (arquivo.exists) arquivo.delete();
    return;
  }
  arquivo.create({ overwrite: true });
  arquivo.write(JSON.stringify(quem));
}
