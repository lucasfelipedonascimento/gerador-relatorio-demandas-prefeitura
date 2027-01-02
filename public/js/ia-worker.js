/** Roda os modelos fora da tela principal, para a câmera não travar. */
import * as ort from '/vendor/ort/ort.wasm.min.mjs';
import { FOLGA, N, daParaMedir, medirTinta, pintar, precisaPintar, reduzir } from '/js/tinta.js';
import { LADO_MINIMO } from '/js/faixa-inteira.js';
import { G, comecoDaRua, lerPinturas, parteChao, parteFaixa, podeTerFaixa } from '/js/pintura.js';
import { daParaContornar, mapearDano } from '/js/dano.js';
import { confirmarCena, juntarManchas, juntarQuadrados, lerDescarte, lerPichacao, parteEntulho, talvezPichacao, verdeDe } from '/js/descarte.js';

ort.env.wasm.wasmPaths = '/vendor/ort/';
// borrar pode esperar; a IA que olha a rua, não: o worker que só borra usa um núcleo (ia.js)
ort.env.wasm.numThreads = self.name === 'borrar' ? 1 : self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;

const LADO = 640, LADO_CENA = 224;
const MESMO = 0.6; // parte da caixa menor coberta pela outra para as duas serem o mesmo problema
const MEDIA = [0.48145466, 0.4578275, 0.40821073], DESVIO = [0.26862954, 0.26130258, 0.27577711];
const LIMIAR_CENA = 0.6;
// cortes escolhidos nas fotos de validação do treino, na ordem das classes de cada modelo
const VIAS = { tipos: ['buraco', 'rachadura'], cortes: [0.53, 0.5], soRua: true };
// acha qualquer faixa de pedestre; quem diz se está apagada é o classificador, com a medição de tinta (tinta.js)
const FAIXA = { tipos: ['faixa'], cortes: [0.5], soRua: true };
// listras medidas que bastam para dizer que a mancha de lixo é tinta de faixa, mesmo com nota baixa e sem o modelo de pintura ver
const FAIXA_FRACA = { ...FAIXA, cortes: [0.25] }, LISTRAS_DE_FAIXA = 2;
// placa fica em pé: caixa com esta parte de chão não é placa (os erros tinham 0,70 ou mais; as placas, 0,33 ou menos)
const PLACA_NO_CHAO = 0.5;
// buraco e rachadura ficam no chão: risco no painel do carro não conta (os de verdade tinham 0,91 ou mais de chão)
const DANO_NO_CHAO = 0.5;
// segunda opinião da faixa: com nota menor que FAIXA_CERTA, o modelo de pintura também tem de ver faixa nesta parte da caixa
const FAIXA_CERTA = 0.7, FAIXA_PARTE = 0.1;
// do carro, a faixa sai em pedaços, e os dos lados com nota baixa: valem se estão na mesma linha de um pedaço certo
const FAIXA_LADOS = { ...FAIXA, cortes: [0.2] }, LINHA_TORTA = 0.35, ALTURA_PARECIDA = 0.6, VAO_ENTRE_LADOS = 3; // em alturas da faixa
// do carro, com a foto em pé, o detector de faixa olha só esta parte do quadrado, a partir de um pouco acima de onde a rua
// começa: vê de mais longe. Com a foto deitada, que já chega esticada a ele, a tira acha menos
const TIRA = 0.5, ACIMA_DA_RUA = 0.06;
const LADO_PINTURA = 512; // linhas, ciclofaixa, lombada, piso e a segunda opinião da faixa (pintura.js)
const NA_DUVIDA = 0.1; // lixo ou entulho: com o contorno a menos disso do meio, a vista de perto ajuda a decidir
// o alagamento só a cena vê, e chão tremido ou com sombra a engana: com esta parte de piso seco na foto, não é
const PISO_SECO = 0.9, QUASE = 0.64;
const CONFERIDAS = 3, FOLGA_MANCHA = 1.15, NADA = 0.5; // a mancha de lixo ou entulho com chance de não ser nada a partir daí sai
const LIMIAR_TRAVA = 0.4; // pessoa, bicicleta e moto: o que está dentro delas não é pichação
// placa em duas etapas (experimental): um modelo acha a placa, outro diz se o recorte está danificado
const LIMIAR_PLACA = 0.5, LIMIAR_DANO = 0.8, LADO_RECORTE = 224, MARGEM_RECORTE = 0.15;
const LADO_MARCA = 960; // maior lado da imagem com a medição de tinta ou o contorno do estrago

let vias, areaDano, pichacao, cena, frases, novos, ehEntulho, rosto, faixa, areaFaixa, estadoFaixa, placa, estadoPlaca, descarte, placaCarro, veiculo, pintura;
const LIMIAR_ROSTO = 0.5; // baixo de propósito: borrar um pouco a mais custa menos que mostrar um rosto
const LIMIAR_PLACA_CARRO = 0.3;
const LIMIAR_VEICULO = 0.15; // baixo de propósito: carro borrado ou cortado ainda conta
const telaDet = new OffscreenCanvas(LADO, LADO).getContext('2d', { willReadFrequently: true });
const telaPintura = new OffscreenCanvas(LADO_PINTURA, LADO_PINTURA).getContext('2d', { willReadFrequently: true });
const telaCena = new OffscreenCanvas(LADO_CENA, LADO_CENA).getContext('2d', { willReadFrequently: true });
const telaRecorte = new OffscreenCanvas(LADO_RECORTE, LADO_RECORTE).getContext('2d', { willReadFrequently: true });
telaRecorte.imageSmoothingQuality = 'high'; // o recorte pode ser bem maior que 224 px

function tensor(ctx, lado, media, desvio) {
  const px = ctx.getImageData(0, 0, lado, lado).data, n = lado * lado, v = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) v[c * n + i] = (px[i * 4 + c] / 255 - media[c]) / desvio[c];
  return new ort.Tensor('float32', v, [1, 3, lado, lado]);
}

/**
 * Detector de várias classes. Um achado por classe: a caixa mais forte e, em `outras`, as demais do mesmo tipo
 * na mesma foto, como um segundo buraco.
 * A imagem é esticada para 640 px, como no treino. Com `soRua`, em foto em pé olha só o quadrado de baixo; com `tira`
 * ([topo, altura] em pontos), só essa parte.
 */
async function detectar(sessao, img, { tipos, cortes, soRua }, tira = null) {
  const quadro = soRua ? Math.min(img.height, img.width) : img.height, [topo, alto] = tira || [img.height - quadro, quadro];
  telaDet.drawImage(img, 0, topo, img.width, alto, 0, 0, LADO, LADO);
  const { notas, caixas } = await correr(sessao, { images: tensor(telaDet, LADO, [0, 0, 0], [1, 1, 1]) }); // notas: [1, n, classes]
  return tipos.flatMap((tipo, c) => {
    const nota = (i) => notas.data[i * tipos.length + c];
    const fortes = Array.from({ length: notas.dims[1] }, (_, i) => i).filter((i) => nota(i) >= cortes[c]).sort((a, b) => nota(b) - nota(a));
    const vistas = [], notasVistas = [];
    for (const m of fortes) {
      const [cx, cy, cw, ch] = caixas.data.subarray(m * 4, m * 4 + 4);
      const x = Math.max(0, cx - cw / 2), y = Math.max(0, cy - ch / 2);
      const q = [x, (topo + y * alto) / img.height, Math.min(1 - x, cw), (Math.min(1 - y, ch) * alto) / img.height];
      if (vistas.every((o) => cobertura(q, o) < MESMO)) { vistas.push(q); notasVistas.push(nota(m)); }
    }
    return vistas.length ? [{ tipo, conf: nota(fortes[0]), caixa: vistas[0], outras: vistas.slice(1), notas: notasVistas }] : [];
  });
}

/** Quanto da menor caixa [x, y, largura, altura] está dentro da outra: pega também a parte marcada de novo dentro do todo. */
function cobertura(a, b) {
  const i = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  const m = Math.min(a[2] * a[3], b[2] * b[3]);
  return m > 0 ? i / m : 1;
}

/** Recorte da caixa com folga, em pixels da foto: [x, y, largura, altura]. */
function comFolga(img, [x, y, l, a]) {
  const x1 = Math.floor(Math.max(x - l * FOLGA, 0) * img.width), y1 = Math.floor(Math.max(y - a * FOLGA, 0) * img.height);
  const x2 = Math.min(Math.ceil((x + l * (1 + FOLGA)) * img.width), img.width);
  const y2 = Math.min(Math.ceil((y + a * (1 + FOLGA)) * img.height), img.height);
  return [x1, y1, x2 - x1, y2 - y1];
}

/** Roda um segmentador no recorte: a imagem reduzida e a nota de cada ponto. */
async function segmentar(sessao, img, [x, y, largura, altura]) {
  const tela = new OffscreenCanvas(largura, altura).getContext('2d', { willReadFrequently: true });
  tela.drawImage(img, x, y, largura, altura, 0, 0, largura, altura);
  const rgb = reduzir(tela.getImageData(0, 0, largura, altura).data, largura, altura);
  const { area } = await correr(sessao, { images: new ort.Tensor('float32', rgb, [1, 3, N, N]) });
  return { rgb, area: area.data };
}

/** O buraco ou a rachadura só com as caixas que estão no chão. */
function soNoChao(img, achado, p) {
  const boas = [achado.caixa, ...achado.outras].map((caixa, i) => ({ caixa, nota: achado.notas[i] })).filter(({ caixa }) => parteChao(p, noQuadrado(img, caixa)) >= DANO_NO_CHAO);
  return boas.length ? [{ ...achado, conf: boas[0].nota, caixa: boas[0].caixa, outras: boas.slice(1).map((b) => b.caixa), notas: boas.map((b) => b.nota) }] : [];
}

/** Põe no buraco ou na rachadura o desenho do contorno de cada caixa. Longe demais, fica só a caixa. */
async function contornar(img, achado) {
  const partes = [];
  for (const caixa of [achado.caixa, ...achado.outras]) {
    if (!daParaContornar(caixa[2] * img.width, caixa[3] * img.height)) continue;
    const recorte = comFolga(img, caixa);
    const mapa = mapearDano((await segmentar(areaDano, img, recorte)).area, VIAS.tipos.indexOf(achado.tipo));
    if (mapa) partes.push({ mapa, recorte });
  }
  return partes.length ? { ...achado, marca: await desenharMarca(img, partes) } : achado;
}

/** Um quadrado da foto (em pé) ou ela inteira (deitada), no tamanho que os modelos de pintura, descarte e pichação leem. */
function quadrado(img, topo) {
  telaPintura.imageSmoothingQuality = 'high';
  telaPintura.drawImage(img, 0, topo, img.width, Math.min(img.height, img.width), 0, 0, LADO_PINTURA, LADO_PINTURA);
  return tensor(telaPintura, LADO_PINTURA, [0, 0, 0], [1, 1, 1]);
}
const doQuadrado = (img, [x, y, l, a]) => { const k = Math.min(img.height, img.width) / img.height; return [x, 1 - k + y * k, l, a * k]; };
const noQuadrado = (img, [x, y, l, a]) => { const k = Math.min(img.height, img.width) / img.height; return [x, (y - 1 + k) / k, l, a / k]; };

let tempos = {}; // ms de cada modelo na leitura atual
const nomes = new Map();
/** Roda um modelo e soma o tempo dele na leitura atual. */
async function correr(sessao, entradas) {
  const t = performance.now(), r = await sessao.run(entradas), nome = nomes.get(sessao) || 'outro';
  tempos[nome] = (tempos[nome] || 0) + performance.now() - t;
  return r;
}

/** Manchas de descarte.js em achados, com o contorno de cada tipo. */
async function emAchados(img, manchas) {
  const achados = [], alto = Math.min(img.height, img.width);
  for (const { tipo, conf, caixas, mapa } of juntarManchas(manchas)) {
    const [caixa, ...outras] = caixas.map((c) => doQuadrado(img, c));
    achados.push({ tipo, conf, caixa, outras, marca: await desenharMarca(img, [{ mapa, lado: G, recorte: [0, img.height - alto, img.width, alto] }]) });
  }
  return achados;
}

const ehSujeira = (a) => a.tipo === 'lixo' || a.tipo === 'entulho';

/** Tira as manchas de lixo e entulho que são a tinta de uma faixa de pedestre. Só roda quando há mancha dessas. */
async function semFaixa(img, sujas) {
  const [achado] = sujas.length ? await detectar(faixa, img, FAIXA_FRACA) : [];
  for (const caixa of achado ? [achado.caixa, ...achado.outras] : []) {
    const [x, y, l, a] = noQuadrado(img, caixa);
    const dentro = (i) => { const px = (i % G + 0.5) / G, py = (Math.floor(i / G) + 0.5) / G; return px >= x && px <= x + l && py >= y && py <= y + a; };
    const fora = sujas.filter((m) => m.l.filter(dentro).length < m.l.length / 2);
    if (fora.length === sujas.length || !daParaMedir(caixa[2] * img.width, caixa[3] * img.height)) continue;
    const { rgb, area } = await segmentar(areaFaixa, img, comFolga(img, caixa));
    if (medirTinta(rgb, area)?.listras >= LISTRAS_DE_FAIXA) sujas = fora;
  }
  return sujas;
}

/**
 * Segunda conferência de lixo e entulho: olha de perto as maiores manchas e tira as que não parecem nada. Com `d`, a saída
 * do descarte.onnx, decide também qual dos dois é; sem ela o contorno é fraco, e fica o tipo que a cena deu.
 */
async function conferir(img, manchas, d) {
  const certas = manchas.filter((m) => !ehSujeira(m)), topo = img.height - Math.min(img.height, img.width);
  for (const m of (await semFaixa(img, manchas.filter(ehSujeira))).slice(0, CONFERIDAS)) {
    const [x, y, l, a] = doQuadrado(img, m.caixa), lado = Math.max(l * img.width, a * img.height) * FOLGA_MANCHA;
    const x1 = Math.max(0, Math.floor((x + l / 2) * img.width - lado / 2)), y1 = Math.max(topo, Math.floor((y + a / 2) * img.height - lado / 2));
    const x2 = Math.min(img.width, Math.ceil((x + l / 2) * img.width + lado / 2)), y2 = Math.min(img.height, Math.ceil((y + a / 2) * img.height + lado / 2));
    telaCena.drawImage(img, x1, y1, x2 - x1, y2 - y1, 0, 0, LADO_CENA, LADO_CENA);
    const e = (await correr(cena, { pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
    const chance = (classe) => chanceNaCena(e, Math.hypot(...e), classe), entulho = chance('entulho');
    if (chance('nada') >= NADA) continue;
    if (!d) { certas.push(m); continue; }
    let parte = parteEntulho(m.l, d);
    if (Math.abs(parte - 0.5) < NA_DUVIDA) parte = (parte + entulho / (entulho + chance('lixo'))) / 2;
    certas.push({ ...m, tipo: parte >= 0.5 ? 'entulho' : 'lixo' });
  }
  return certas;
}

/**
 * A cena inteira acusa lixo ou entulho até em areia de obra: só vale o que o modelo de contorno também enxerga, mesmo
 * fraco. `d`, `manchas` e `vistos`: o que ele já respondeu, leu e entregou nesta foto.
 */
async function olharCena(img, { p, d, manchas, vistos }) {
  const seco = parteChao(p, [0, 0, 1, 1]) >= PISO_SECO;
  const achados = (await classificarCena(img)).filter((a) => a.tipo !== 'alagamento' || !seco).map((a) => (a.tipo === 'alagamento' ? { ...a, conf: Math.min(QUASE, a.conf) } : a)), suspeito = achados.find(ehSujeira);
  const fracas = suspeito && !manchas.some(ehSujeira) ? await emAchados(img, await conferir(img, confirmarCena(d, p, suspeito.tipo, suspeito.conf))) : [];
  return [...fracas, ...achados.filter((a) => !ehSujeira(a) && vistos.every((v) => v.tipo !== a.tipo))].map((a) => ({ ...a, daCena: true }));
}

/** Pichação e grafite, com contorno. O desenho da placa, a bicicleta e a tatuagem ficam de fora. */
async function acharPichacao(img, chao) {
  const ver = async (images) => (await correr(pichacao, { images })).pichacao.data, k = Math.min(1, img.width / img.height);
  let q = await ver(chao);
  if (k < 1) q = juntarQuadrados(await ver(quadrado(img, 0)), q, k);
  if (!talvezPichacao(q, k)) return [];
  const { caixas, outros } = await rodarEsticada(veiculo, img), n = outros.dims[2];
  const gente = Array.from({ length: outros.dims[1] }, (_, i) => i).filter((i) => Math.max(...outros.data.subarray(i * n, i * n + n)) >= LIMIAR_TRAVA)
    .map((i) => { const [cx, cy, w, h] = caixas.data.subarray(i * 4, i * 4 + 4); return [cx - w / 2, cy - h / 2, w, h]; });
  const placas = (await achadasEm(placa, img, LIMIAR_PLACA)).map(([x1, y1, x2, y2]) => [x1, y1, x2 - x1, y2 - y1]);
  const r = lerPichacao(q, [...gente, ...placas], k);
  return r ? [{ tipo: r.tipo, conf: r.conf, caixa: r.caixas[0], outras: r.caixas.slice(1), marca: await desenharMarca(img, [{ mapa: r.mapa, lado: G, recorte: [0, 0, img.width, img.height] }]) }] : [];
}

/** Linha gasta, ciclofaixa apagada e lombada. */
async function acharPinturas(img, p) {
  const achados = [];
  for (const { tipo, conf, caixas, mapa, detalhe } of lerPinturas(p)) {
    const alto = Math.min(img.height, img.width), [caixa, ...outras] = caixas.map((c) => doQuadrado(img, c));
    achados.push({ tipo, conf, caixa, outras, detalhe, marca: mapa ? await desenharMarca(img, [{ mapa, lado: G, recorte: [0, img.height - alto, img.width, alto] }]) : null });
  }
  return achados;
}

/**
 * Faixas de pedestre (experimental). `achado`: as que precisam de pintura, a mais gasta primeiro. `inteira`: o que
 * faixa-worker.js precisa para levar a faixa até o outro lado da rua, com a medição certa das listras que faltam.
 */
async function acharFaixas(img, p, andando) {
  const [achado] = await detectar(faixa, img, FAIXA_LADOS, andando && img.height > img.width ? tiraDaRua(img, p) : null);
  let medidas = [];
  const medir = async (caixa) => {
    const recorte = comFolga(img, caixa), { rgb, area } = await segmentar(areaFaixa, img, recorte), medida = medirTinta(rgb, area);
    if (!medida) return null;
    const { mapa, grade, ...tinta } = medida;
    return { caixa, tinta, mapa, grade, recorte };
  };
  const lados = [];
  for (const [i, caixa] of (achado ? [achado.caixa, ...achado.outras] : []).entries()) { // da maior nota para a menor
    const nota = achado.notas[i];
    if (nota < FAIXA.cortes[0]) { lados.push(caixa); continue; }
    if (nota < FAIXA_CERTA && parteFaixa(p, noQuadrado(img, caixa)) < FAIXA_PARTE) continue; // seta, zebrado
    if (!daParaMedir(caixa[2] * img.width, caixa[3] * img.height, andando)) continue; // longe demais
    const m = await medir(caixa);
    if (!m) continue;
    m.tinta.gasta = await chanceDeDano(estadoFaixa, img, [caixa[0], caixa[1], caixa[0] + caixa[2], caixa[1] + caixa[3]]);
    medidas.push({ ...m, conf: nota });
  }
  for (const m of [...medidas]) { // os pedaços da mesma faixa são medidos de novo juntos, se assim aparecem mais listras
    if (!medidas.includes(m)) continue;
    const iguais = medidas.filter((o) => o !== m && mesmaFaixa(m.caixa, o.caixa, img)), todas = [m.caixa, ...iguais.map((o) => o.caixa), ...lados.filter((l) => mesmaFaixa(m.caixa, l, img))];
    if (todas.length < 2) continue;
    const x = Math.min(...todas.map((c) => c[0])), y = Math.min(...todas.map((c) => c[1]));
    const junta = await medir([x, y, Math.max(...todas.map((c) => c[0] + c[2])) - x, Math.max(...todas.map((c) => c[1] + c[3])) - y]);
    if (!junta || junta.tinta.listras <= Math.max(m.tinta.listras, ...iguais.map((o) => o.tinta.listras))) continue;
    junta.tinta.gasta = Math.max(m.tinta.gasta, ...iguais.map((o) => o.tinta.gasta));
    medidas = medidas.filter((o) => !iguais.includes(o)).map((o) => (o === m ? { ...junta, conf: m.conf } : o));
  }
  if (!medidas.length) return {};
  const gastas = medidas.filter((m) => precisaPintar(m.tinta)).sort((a, b) => b.tinta.gasta - a.tinta.gasta);
  const principal = gastas[0] || medidas.reduce((a, b) => (b.caixa[2] * b.caixa[3] > a.caixa[2] * a.caixa[3] ? b : a));
  const inteira = juntarInteira(img, p, principal, gastas.slice(1));
  if (!gastas.length) return { inteira };
  return {
    inteira,
    achado: {
      tipo: 'faixa', conf: principal.conf, caixa: principal.caixa, outras: gastas.slice(1).map((g) => g.caixa),
      tinta: principal.tinta, marca: await desenharMarca(img, gastas),
    },
  };
}

/** [topo, altura] em pontos da foto: a tira da rua que o detector de faixa olha com o carro andando. */
function tiraDaRua(img, p) {
  const lado = Math.min(img.height, img.width), alto = Math.round(lado * TIRA);
  return [Math.max(0, Math.min(img.height - alto, img.height - lado + Math.round((comecoDaRua(p) - ACIMA_DA_RUA) * lado))), alto];
}

/** Dois pedaços lado a lado da mesma faixa: na mesma linha da foto, com altura parecida e perto um do outro. */
function mesmaFaixa([x, y, l, a], [x2, y2, l2, a2], img) {
  const alta = Math.max(a, a2), vao = (Math.max(x, x2) - Math.min(x + l, x2 + l2)) * img.width;
  return Math.abs(y + a / 2 - y2 - a2 / 2) <= LINHA_TORTA * alta && Math.min(a, a2) >= ALTURA_PARECIDA * alta && vao <= VAO_ENTRE_LADOS * alta * img.height;
}

/** O quadrado de baixo da foto e as contas da medição, na escala em que faixa-inteira.js trabalha. */
function juntarInteira(img, p, { grade, recorte: [x, y, l, a], tinta, caixa, conf }, outras) {
  const lado = Math.min(img.width, img.height), topo = img.height - lado, escala = Math.max(1, LADO_MINIMO / lado);
  const w = Math.round(img.width * escala), h = Math.round(lado * escala), tela = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  tela.imageSmoothingQuality = 'high';
  tela.drawImage(img, 0, topo, img.width, lado, 0, 0, w, h);
  const px = tela.getImageData(0, 0, w, h).data, claro = new Uint8Array(w * h);
  for (let i = 0; i < claro.length; i++) claro[i] = Math.min(px[4 * i], px[4 * i + 1], px[4 * i + 2]);
  return {
    claro, w, h, grade, escala, alto: img.height * escala, pintura: p, tinta, caixa, conf,
    recorte: [x, y - topo, x + l, y - topo + a].map((v) => v * escala), outras: outras.map((o) => ({ mapa: o.mapa, recorte: o.recorte })),
  };
}

/** Os mapas (medição da faixa ou contorno do estrago) numa imagem transparente do formato da foto, para a revisão mostrar por cima dela. */
function desenharMarca(img, partes) {
  const escala = Math.min(1, LADO_MARCA / Math.max(img.width, img.height));
  const tela = new OffscreenCanvas(Math.round(img.width * escala), Math.round(img.height * escala)), g = tela.getContext('2d');
  for (const { mapa, recorte, lado = N } of partes) {
    const pequena = new OffscreenCanvas(lado, lado);
    pequena.getContext('2d').putImageData(new ImageData(pintar(mapa), lado, lado), 0, 0);
    g.drawImage(pequena, ...recorte.map((v) => v * escala));
  }
  return tela.convertToBlob({ type: 'image/png' });
}

/** Sobreposição de duas caixas [x1, y1, x2, y2]: área comum dividida pela área total. */
function sobreposicao(a, b) {
  const i = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u > 0 ? i / u : 0;
}

/** Roda um detector com a foto inteira esticada para 640 px. */
function rodarEsticada(sessao, img) {
  telaDet.drawImage(img, 0, 0, img.width, img.height, 0, 0, LADO, LADO);
  return correr(sessao, { images: tensor(telaDet, LADO, [0, 0, 0], [1, 1, 1]) });
}

/** Caixas [x1, y1, x2, y2] de um detector de uma classe, a partir da nota mínima. */
async function achadasEm(sessao, img, minima) {
  const { notas, caixas } = await rodarEsticada(sessao, img);
  return [...notas.data.keys()].filter((i) => notas.data[i] >= minima).map((i) => {
    const [cx, cy, w, h] = caixas.data.subarray(i * 4, i * 4 + 4);
    return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
  });
}

/**
 * O detector de placas de carro também dispara em bueiro, areia, lixo e placa de trânsito. Só se borra o que
 * está dentro de um veículo e fora de uma placa de trânsito.
 */
async function soEmVeiculos(img, candidatas) {
  if (!candidatas.length) return candidatas;
  veiculo ??= await ort.InferenceSession.create('/modelos/veiculo.onnx', { executionProviders: ['wasm'] });
  placa ??= await ort.InferenceSession.create('/modelos/placa.onnx', { executionProviders: ['wasm'] });
  const veiculos = await achadasEm(veiculo, img, LIMIAR_VEICULO), sinais = await achadasEm(placa, img, LIMIAR_PLACA);
  return candidatas.filter(([x, y, w, h]) => {
    const cx = x + w / 2, cy = y + h / 2;
    const contem = ([x1, y1, x2, y2]) => cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
    return veiculos.some(contem) && !sinais.some(contem);
  });
}

/** Nota de um classificador de estado (placa danificada, faixa gasta) para o que está na caixa [x1, y1, x2, y2]. */
async function chanceDeDano(sessao, img, q) {
  // recorte com 15% de folga, como no treino
  const mx = (q[2] - q[0]) * MARGEM_RECORTE, my = (q[3] - q[1]) * MARGEM_RECORTE;
  const x1 = Math.floor(Math.max(q[0] - mx, 0) * img.width), y1 = Math.floor(Math.max(q[1] - my, 0) * img.height);
  const x2 = Math.min(Math.floor(Math.min(q[2] + mx, 1) * img.width) + 1, img.width);
  const y2 = Math.min(Math.floor(Math.min(q[3] + my, 1) * img.height) + 1, img.height);
  telaRecorte.drawImage(img, x1, y1, x2 - x1, y2 - y1, 0, 0, LADO_RECORTE, LADO_RECORTE);
  const { dano } = await correr(sessao, { images: tensor(telaRecorte, LADO_RECORTE, [0, 0, 0], [1, 1, 1]) });
  return dano.data[0];
}

/** Placas de trânsito danificadas (experimental). Olha cada placa achada; a de maior chance de dano vem primeiro. */
async function acharPlacaDanificada(img, p) {
  const { notas, caixas } = await rodarEsticada(placa, img);
  const candidatas = [...notas.data.keys()].filter((i) => notas.data[i] >= LIMIAR_PLACA)
    .sort((a, b) => notas.data[b] - notas.data[a]);
  const vistas = [];
  const danificadas = [];
  for (const i of candidatas) {
    const [cx, cy, cw, ch] = caixas.data.subarray(i * 4, i * 4 + 4);
    const q = [Math.max(cx - cw / 2, 0), Math.max(cy - ch / 2, 0), Math.min(cx + cw / 2, 1), Math.min(cy + ch / 2, 1)];
    if (vistas.some((o) => sobreposicao(q, o) >= 0.5)) continue; // a mesma placa de novo
    vistas.push(q);
    if (parteChao(p, noQuadrado(img, [q[0], q[1], q[2] - q[0], q[3] - q[1]])) >= PLACA_NO_CHAO) continue; // asfalto tremido ou sarjeta
    const conf = await chanceDeDano(estadoPlaca, img, q);
    if (conf >= LIMIAR_DANO) danificadas.push({ conf, caixa: [q[0], q[1], q[2] - q[0], q[3] - q[1]] });
  }
  if (!danificadas.length) return null;
  const [principal, ...demais] = danificadas.sort((a, b) => b.conf - a.conf);
  return { tipo: 'placa', ...principal, outras: demais.map((d) => d.caixa) };
}

/** Recortes quadrados encostados na base da imagem, onde ficam a rua e a calçada. */
function recortes({ width: w, height: h }) {
  const m = Math.min(w, h), y = h - m;
  return w > 1.15 * h ? [[0, y, m], [(w - m) / 2, y, m], [w - m, y, m]] : [[0, y, m]];
}

/** Fração da semelhança que fica com as primeiras `n` frases da lista. */
function parte(e, norma, lista, n) {
  const s = lista.map((f) => 100 * f.reduce((acc, fx, i) => acc + fx * e[i], 0) / norma);
  const topo = Math.max(...s), p = s.map((x) => Math.exp(x - topo));
  return p.slice(0, n).reduce((a, b) => a + b, 0) / p.reduce((a, b) => a + b, 0);
}

/** Chance de ser `classe` (nada, lixo, entulho ou galhos), pela cabeça treinada sobre o vetor do cena.onnx (public/modelos/cena-entulho.json). */
function chanceNaCena(e, norma, classe) {
  const { classes, escala, pesos, vies } = ehEntulho;
  const s = pesos.map((linha, c) => vies[c] + (escala * linha.reduce((acc, w, i) => acc + w * e[i], 0)) / norma);
  const topo = Math.max(...s), p = s.map((x) => Math.exp(x - topo));
  return p[classes.indexOf(classe)] / p.reduce((a, b) => a + b);
}

/** Lixo, entulho ou mato (só o mais provável) e os tipos novos, que são julgados um a um. */
async function classificarCena(img) {
  const melhor = {}, dosNovos = {};
  let entulhado = 0;
  for (const [x, y, m] of recortes(img)) {
    telaCena.drawImage(img, x, y, m, m, 0, 0, LADO_CENA, LADO_CENA);
    const e = (await correr(cena, { pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
    const norma = Math.hypot(...e);
    entulhado = Math.max(entulhado, chanceNaCena(e, norma, 'entulho'));
    const s = frases.emb.map((f) => 100 * f.reduce((acc, fx, i) => acc + fx * e[i], 0) / norma);
    const topo = Math.max(...s), p = s.map((x2) => Math.exp(x2 - topo)), total = p.reduce((a, b) => a + b);
    const soma = {};
    p.forEach((v, i) => { soma[frases.classes[i]] = (soma[frases.classes[i]] || 0) + v / total; });
    for (const k of Object.keys(soma)) melhor[k] = Math.max(melhor[k] || 0, soma[k]);
    // cada tipo novo disputa sozinho com as frases de sempre, sem mudar o resultado acima
    for (const t of novos.tipos) {
      const v = parte(e, norma, [...t.emb, ...frases.emb, ...novos.normais], t.emb.length);
      dosNovos[t.tipo] = Math.max(dosNovos[t.tipo] || 0, v);
    }
  }
  delete melhor.nada;
  // lixo e entulho se confundem: fica só o mais provável
  let [tipo, conf] = Object.entries(melhor).sort((a, b) => b[1] - a[1])[0];
  // as frases chamam pilha de entulho de lixo: aí quem decide é a cabeça treinada
  if (tipo === 'lixo' && conf >= LIMIAR_CENA && entulhado >= ehEntulho.corte) [tipo, conf] = ['entulho', entulhado];
  return [
    ...(conf >= LIMIAR_CENA ? [{ tipo, conf, caixa: null }] : []),
    ...novos.tipos.filter((t) => dosNovos[t.tipo] >= t.corte).map((t) => ({ tipo: t.tipo, conf: dosNovos[t.tipo], caixa: null })),
  ];
}

/** Olha de perto o chão (três quadrados pequenos na base). No paralelepípedo, a junta parece rachadura. */
async function ehParalelepipedo(img) {
  const { corte, fracao, emb, contra } = novos.pedra;
  const { width: w, height: h } = img, m = Math.floor(Math.min(w, h) * fracao);
  let soma = 0;
  for (const x of [0, (w - m) / 2, w - m]) {
    telaCena.drawImage(img, x, h - m, m, m, 0, 0, LADO_CENA, LADO_CENA);
    const e = (await correr(cena, { pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
    soma += parte(e, Math.hypot(...e), [...emb, ...contra], emb.length);
  }
  return soma / 3 >= corte;
}

/** Pedaços de 640 px que cobrem um lado, com sobra entre eles. */
function posicoes(n) {
  if (n <= LADO) return [0];
  const k = Math.ceil((n - LADO) / 480) + 1;
  return Array.from({ length: k }, (_, i) => Math.round((i * (n - LADO)) / (k - 1)));
}

/** Caixas [x, y, largura, altura] em fração da imagem. Olha a foto inteira e em pedaços, para achar rostos pequenos. */
async function acharRostos(img) {
  rosto ??= await ort.InferenceSession.create('/modelos/rosto.onnx', { executionProviders: ['wasm'] });
  const janelas = [[0, 0, img.width, img.height]];
  if (Math.max(img.width, img.height) > LADO) {
    for (const y of posicoes(img.height)) for (const x of posicoes(img.width)) {
      janelas.push([x, y, Math.min(LADO, img.width), Math.min(LADO, img.height)]);
    }
  }
  const caixas = [];
  for (const [jx, jy, jw, jh] of janelas) {
    const esc = Math.min(1, LADO / Math.max(jw, jh));
    telaDet.fillStyle = '#000'; telaDet.fillRect(0, 0, LADO, LADO);
    telaDet.drawImage(img, jx, jy, jw, jh, 0, 0, jw * esc, jh * esc);
    // o YuNet espera azul, verde, vermelho, de 0 a 255
    const px = telaDet.getImageData(0, 0, LADO, LADO).data, n = LADO * LADO, v = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) v[c * n + i] = px[i * 4 + 2 - c];
    const s = await rosto.run({ input: new ort.Tensor('float32', v, [1, 3, LADO, LADO]) });
    for (const passo of [8, 16, 32]) {
      const cls = s[`cls_${passo}`].data, obj = s[`obj_${passo}`].data, bbox = s[`bbox_${passo}`].data, col = LADO / passo;
      for (let i = 0; i < cls.length; i++) {
        if (Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i]))) < LIMIAR_ROSTO) continue;
        const w = Math.exp(bbox[i * 4 + 2]) * passo, h = Math.exp(bbox[i * 4 + 3]) * passo;
        const x = (i % col + bbox[i * 4]) * passo - w / 2, y = (Math.floor(i / col) + bbox[i * 4 + 1]) * passo - h / 2;
        caixas.push([(jx + x / esc) / img.width, (jy + y / esc) / img.height, w / esc / img.width, h / esc / img.height]);
      }
    }
  }
  return caixas;
}

/**
 * Placas de veículos, no mesmo formato de acharRostos. Olha a foto inteira e em nove pedaços.
 * A moldura cinza em volta de cada pedaço parece uma placa para o modelo: daí o filtro de tamanho e formato.
 */
async function acharPlacasDeCarro(img) {
  placaCarro ??= await ort.InferenceSession.create('/modelos/placa-carro.onnx', { executionProviders: ['wasm'] });
  const L = 384, tela = new OffscreenCanvas(L, L).getContext('2d', { willReadFrequently: true });
  const t = Math.floor(Math.max(img.width, img.height) * 0.55);
  const inicios = (n) => [...new Set([0, Math.max(0, Math.floor((n - t) / 2)), Math.max(0, n - t)])];
  const janelas = [[0, 0, img.width, img.height]];
  for (const x of inicios(img.width)) for (const y of inicios(img.height)) {
    janelas.push([x, y, Math.min(t, img.width - x), Math.min(t, img.height - y)]);
  }
  const caixas = [];
  for (const [jx, jy, jw, jh] of janelas) {
    const esc = L / Math.max(jw, jh), w = Math.round(jw * esc), h = Math.round(jh * esc);
    const dx = Math.floor((L - w) / 2), dy = Math.floor((L - h) / 2);
    tela.fillStyle = 'rgb(114, 114, 114)'; tela.fillRect(0, 0, L, L);
    tela.drawImage(img, jx, jy, jw, jh, dx, dy, w, h);
    const px = tela.getImageData(0, 0, L, L).data, n = L * L, v = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) v[c * n + i] = px[i * 4 + c] / 255;
    const s = await placaCarro.run({ [placaCarro.inputNames[0]]: new ort.Tensor('float32', v, [1, 3, L, L]) });
    const d = s[placaCarro.outputNames[0]].data; // linhas de [lote, x0, y0, x1, y1, classe, nota]
    for (let i = 0; i < d.length; i += 7) {
      const bw = d[i + 3] - d[i + 1], bh = d[i + 4] - d[i + 2], forma = bw / Math.max(bh, 1);
      if (d[i + 6] < LIMIAR_PLACA_CARRO || bw >= 0.35 * w || bh >= 0.2 * h || forma <= 0.8 || forma >= 6) continue;
      caixas.push([(jx + (d[i + 1] - dx) / esc) / img.width, (jy + (d[i + 2] - dy) / esc) / img.height,
        bw / esc / img.width, bh / esc / img.height]);
    }
  }
  return soEmVeiculos(img, caixas);
}

async function baixar(url, aoAvancar) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falha ao baixar ${url}`);
  const partes = []; let lido = 0;
  for (const leitor = r.body.getReader(); ;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value); lido += value.length; aoAvancar(lido);
  }
  return new Uint8Array(await new Blob(partes).arrayBuffer());
}

// uma inferência de cada vez: o ONNX em WebAssembly não aceita duas ao mesmo tempo
let fila = Promise.resolve();
self.onmessage = ({ data }) => { fila = fila.then(() => atender(data)); };

let vez = 0; // de quem é a vez no revezamento
const REVEZAM = [
  { tipos: () => [...new Set(frases.classes), 'entulho', ...novos.tipos.map((t) => t.tipo)].map((t) => `cena:${t}`), rodar: olharCena },
  { tipos: () => ['pichacao'], rodar: (img, { chao }) => acharPichacao(img, chao) },
  { tipos: () => ['placa'], rodar: async (img, { p }) => [await acharPlacaDanificada(img, p)] },
];

/** Só a faixa de pedestre, num quadro que a câmera viu enquanto a IA olhava outro: no carro ela fica à vista por pouco mais de um segundo. */
async function olharFaixa(imagem) {
  const p = (await correr(pintura, { images: quadrado(imagem, imagem.height - Math.min(imagem.height, imagem.width)) })).pintura.data;
  const { achado, inteira } = podeTerFaixa(p) ? await acharFaixas(imagem, p, true) : {};
  return { achados: achado ? [achado] : [], olhados: ['faixa'], inteira };
}

/**
 * O que está no chão e passa depressa (buraco, rachadura, faixa, linhas, lombada, entulho, lixo, galhos e mato) é
 * procurado em toda foto. O resto se reveza, um por foto, ou dois com o celular parado. olhados: os tipos que esta foto poderia mostrar.
 */
async function olhar(imagem, parado, andando) {
  const chao = quadrado(imagem, imagem.height - Math.min(imagem.height, imagem.width));
  const p = (await correr(pintura, { images: chao })).pintura.data, doAsfalto = (await detectar(vias, imagem, VIAS)).flatMap((a) => soNoChao(imagem, a, p));
  let buraco = doAsfalto.find((a) => a.tipo === 'buraco');
  let rachadura = doAsfalto.find((a) => a.tipo === 'rachadura');
  if (rachadura && await ehParalelepipedo(imagem)) rachadura = undefined;
  if (buraco) buraco = await contornar(imagem, buraco);
  if (rachadura) rachadura = await contornar(imagem, rachadura);
  const { achado: apagada, inteira } = parado || podeTerFaixa(p) ? await acharFaixas(imagem, p, andando) : {}, pinturas = await acharPinturas(imagem, p);
  const d = (await correr(descarte, { images: chao })).descarte.data, manchas = lerDescarte(d, p, verdeDe(chao.data)), vistos = await emAchados(imagem, await conferir(imagem, manchas, d));
  const olhados = ['buraco', 'rachadura', 'faixa', 'linha', 'ciclofaixa', 'lombada', 'entulho', 'lixo', 'poda', 'mato'], resto = [...vistos];
  for (let i = 0; i < (parado ? 2 : 1); i++) {
    const r = REVEZAM[vez++ % REVEZAM.length];
    olhados.push(...r.tipos()); resto.push(...await r.rodar(imagem, { p, d, manchas, vistos, chao }));
  }
  // a ordem importa: a tela da câmera destaca o primeiro achado
  return { achados: [buraco, apagada, rachadura, ...pinturas, ...resto].filter(Boolean), olhados, inteira };
}

async function atender({ id, acao, imagem, parado, andando, soFaixa }) {
  try {
    if (acao === 'carregar') {
      const lido = Array(12).fill(0), total = 125.1e6; // tamanho somado dos doze modelos
      const avisar = (i) => (n) => { lido[i] = n; self.postMessage({ progresso: Math.min(1, lido.reduce((a, b) => a + b) / total) }); };
      const [a, b, c, d, g, h, i, v, l, e, m, o, f, n, t] = await Promise.all([
        baixar('/modelos/vias.onnx', avisar(0)), baixar('/modelos/cena.onnx', avisar(1)),
        baixar('/modelos/faixa.onnx', avisar(2)), baixar('/modelos/pichacao.onnx', avisar(3)),
        baixar('/modelos/placa.onnx', avisar(4)), baixar('/modelos/placa-estado.onnx', avisar(5)),
        baixar('/modelos/descarte.onnx', avisar(6)), baixar('/modelos/veiculo.onnx', avisar(7)),
        baixar('/modelos/pintura.onnx', avisar(8)), baixar('/modelos/faixa-estado.onnx', avisar(9)),
        baixar('/modelos/faixa-area.onnx', avisar(10)), baixar('/modelos/dano-area.onnx', avisar(11)),
        fetch('/modelos/cena.json').then((r) => r.json()),
        fetch('/modelos/cena-novos.json').then((r) => r.json()),
        fetch('/modelos/cena-entulho.json').then((r) => r.json()),
      ]);
      frases = f;
      novos = n;
      ehEntulho = t;
      vias = await ort.InferenceSession.create(a, { executionProviders: ['wasm'] });
      areaDano = await ort.InferenceSession.create(o, { executionProviders: ['wasm'] });
      cena = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] });
      faixa = await ort.InferenceSession.create(c, { executionProviders: ['wasm'] });
      pichacao = await ort.InferenceSession.create(d, { executionProviders: ['wasm'] });
      areaFaixa = await ort.InferenceSession.create(m, { executionProviders: ['wasm'] });
      estadoFaixa = await ort.InferenceSession.create(e, { executionProviders: ['wasm'] });
      placa = await ort.InferenceSession.create(g, { executionProviders: ['wasm'] });
      estadoPlaca = await ort.InferenceSession.create(h, { executionProviders: ['wasm'] });
      descarte = await ort.InferenceSession.create(i, { executionProviders: ['wasm'] });
      veiculo = await ort.InferenceSession.create(v, { executionProviders: ['wasm'] });
      pintura = await ort.InferenceSession.create(l, { executionProviders: ['wasm'] });
      // quem borra é outro worker (ia.js): aqui só se garante a cópia para usar sem internet
      await Promise.all(['rosto', 'placa-carro'].map((x) => fetch(`/modelos/${x}.onnx`).then((r) => r.arrayBuffer())));
      for (const [nome, x] of Object.entries({ vias, cena, faixa, pichacao, pintura, descarte, placa, veiculo, 'dano-area': areaDano, 'faixa-area': areaFaixa, 'faixa-estado': estadoFaixa, 'placa-estado': estadoPlaca })) nomes.set(x, nome);
      self.postMessage({ id, ok: true });
    } else if (acao === 'rostos') { // tudo o que se borra: rostos e placas de veículos
      const caixas = [...await acharRostos(imagem), ...await acharPlacasDeCarro(imagem)];
      imagem.close();
      self.postMessage({ id, ok: caixas });
    } else {
      const t = performance.now();
      tempos = {};
      const { achados, olhados, inteira } = soFaixa ? await olharFaixa(imagem) : await olhar(imagem, parado, andando);
      imagem.close();
      self.postMessage({ id, ok: { achados, olhados, inteira, ms: Math.round(performance.now() - t), modelos: Object.fromEntries(Object.entries(tempos).map(([k, v]) => [k, Math.round(v)])) } }, inteira ? [inteira.claro.buffer] : []);
    }
  } catch (e) { self.postMessage({ id, erro: String(e?.message || e) }); }
}
