/** Zip com as fotos de um dia, o que foi corrigido e o tempo de cada leitura, para treinar e acelerar a IA.
 *  Não leva endereço nem coordenadas. */
import { resumir } from '/js/leituras.js';

const TABELA = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (dados) => (dados.reduce((c, b) => TABELA[(c ^ b) & 255] ^ (c >>> 8), ~0) ^ ~0) >>> 0;

/** Cabeçalho: cada campo é [valor, bytes], em little-endian. */
function cabecalho(campos) {
  const d = new DataView(new ArrayBuffer(campos.reduce((s, [, n]) => s + n, 0)));
  let p = 0;
  for (const [v, n] of campos) {
    if (n === 4) d.setUint32(p, v, true); else d.setUint16(p, v, true);
    p += n;
  }
  return new Uint8Array(d.buffer);
}

/** Zip sem compressão (JPEG já é comprimido). arquivos: [{ nome, dados: Uint8Array }] */
export function zip(arquivos) {
  const corpo = [], indice = [];
  let posicao = 0, tamanhoIndice = 0;
  for (const { nome, dados } of arquivos) {
    const n = new TextEncoder().encode(nome);
    // versão, sinalizadores (nome em UTF-8), método, hora, data (01/01/1980), CRC, tamanhos, nome, extra
    const comum = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc32(dados), 4], [dados.length, 4], [dados.length, 4], [n.length, 2], [0, 2]];
    const local = cabecalho([[0x04034b50, 4], ...comum]);
    const entrada = cabecalho([[0x02014b50, 4], [20, 2], ...comum, [0, 2], [0, 2], [0, 2], [0, 4], [posicao, 4]]);
    corpo.push(local, n, dados);
    indice.push(entrada, n);
    posicao += local.length + n.length + dados.length;
    tamanhoIndice += entrada.length + n.length;
  }
  const fim = cabecalho([[0x06054b50, 4], [0, 2], [0, 2], [arquivos.length, 2], [arquivos.length, 2], [tamanhoIndice, 4], [posicao, 4], [0, 2]]);
  return new Blob([...corpo, ...indice, fim], { type: 'application/zip' });
}

export async function exportarZip(ocorrencias, leituras = []) {
  const arquivos = [], dados = [];
  for (const o of ocorrencias.flatMap((x) => [x, ...(x.mais || [])])) {
    const foto = `fotos/${o.id}.jpg`;
    arquivos.push({ nome: foto, dados: new Uint8Array(await o.foto.arrayBuffer()) });
    dados.push({
      foto, quando: o.t, origem: o.origem, tipoIA: o.tipoIA ?? null, tipo: o.tipo,
      confianca: o.conf, caixa: o.caixa ?? null, outras: o.outras ?? [], tinta: o.tinta ? [o.tinta.media, o.tinta.pior, o.tinta.gasta ?? 0, o.tinta.faltam ?? 0] : null, incluir: o.incluir, obs: o.obs, contorno: false, junto: o.junto || '', pintura: o.pintura || '', naoE: o.naoE || '',
    });
  }
  arquivos.push({ nome: 'dados.json', dados: new TextEncoder().encode(JSON.stringify(dados, null, 1)) });
  const aparelho = { app: 'site', navegador: navigator.userAgent, nucleos: navigator.hardwareConcurrency ?? null };
  arquivos.push({ nome: 'leituras.json', dados: new TextEncoder().encode(JSON.stringify({ aparelho, resumo: resumir(leituras), leituras }, null, 1)) });
  return zip(arquivos);
}
