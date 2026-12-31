/** Roda os modelos fora da tela principal, para a câmera não travar. */
import * as ort from '/vendor/ort/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = '/vendor/ort/';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;

const LADO = 640, LADO_CENA = 224;
const MEDIA = [0.48145466, 0.4578275, 0.40821073], DESVIO = [0.26862954, 0.26130258, 0.27577711];
const LIMIAR_CENA = 0.6;
// cortes escolhidos nas fotos de validação do treino, na ordem das classes de cada modelo
const VIAS = { tipos: ['buraco', 'rachadura'], cortes: [0.53, 0.5], soRua: true };
// lombada amarela e preta (experimental): acha a lombada, mas não diz se a pintura está apagada
const LOMBADA = { tipos: ['lombada'], cortes: [0.6], soRua: true };
// a classe de placa do cidade.onnx não é mais usada: o corte 2 nunca é alcançado
const CIDADE = { tipos: ['pichacao', 'placa'], cortes: [0.7, 2], soRua: false };
// entulho pequeno e distante, visto de carro ou moto (experimental): só a classe de entulho é usada
const ENTULHO = { tipos: ['lixo', 'entulho', 'poda'], cortes: [2, 0.8, 2], soRua: false };
// placa em duas etapas (experimental): um modelo acha a placa, outro diz se o recorte está danificado
const LIMIAR_PLACA = 0.5, LIMIAR_DANO = 0.8, LADO_RECORTE = 224, MARGEM_PLACA = 0.15;
const LIMIAR_FAIXA = 0.8; // experimental: corte escolhido nas fotos de validação do treino

let vias, cidade, cena, frases, novos, ehEntulho, rosto, faixa, placa, estadoPlaca, entulho, placaCarro, veiculo, lombada;
const LIMIAR_ROSTO = 0.5; // baixo de propósito: borrar um pouco a mais custa menos que mostrar um rosto
const LIMIAR_PLACA_CARRO = 0.3;
const LIMIAR_VEICULO = 0.15; // baixo de propósito: carro borrado ou cortado ainda conta
const telaDet = new OffscreenCanvas(LADO, LADO).getContext('2d', { willReadFrequently: true });
const telaCena = new OffscreenCanvas(LADO_CENA, LADO_CENA).getContext('2d', { willReadFrequently: true });
const telaPlaca = new OffscreenCanvas(LADO_RECORTE, LADO_RECORTE).getContext('2d', { willReadFrequently: true });
telaPlaca.imageSmoothingQuality = 'high'; // o recorte pode ser bem maior que 224 px

function tensor(ctx, lado, media, desvio) {
  const px = ctx.getImageData(0, 0, lado, lado).data, n = lado * lado, v = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) v[c * n + i] = (px[i * 4 + c] / 255 - media[c]) / desvio[c];
  return new ort.Tensor('float32', v, [1, 3, lado, lado]);
}

/**
 * Detector de várias classes: a candidata mais forte de cada uma, acima do corte.
 * A imagem é esticada para 640 px, como no treino. Com `soRua`, em foto em pé olha só o quadrado de baixo.
 */
async function detectar(sessao, img, { tipos, cortes, soRua }) {
  const alto = soRua ? Math.min(img.height, img.width) : img.height, topo = img.height - alto;
  telaDet.drawImage(img, 0, topo, img.width, alto, 0, 0, LADO, LADO);
  const { notas, caixas } = await sessao.run({ images: tensor(telaDet, LADO, [0, 0, 0], [1, 1, 1]) }); // notas: [1, n, classes]
  return tipos.flatMap((tipo, c) => {
    let m = -1, conf = cortes[c];
    for (let i = 0; i < notas.dims[1]; i++) {
      const v = notas.data[i * tipos.length + c];
      if (v >= conf) { conf = v; m = i; }
    }
    if (m < 0) return [];
    const [cx, cy, cw, ch] = caixas.data.subarray(m * 4, m * 4 + 4);
    const x = Math.max(0, cx - cw / 2), y = Math.max(0, cy - ch / 2);
    return [{ tipo, conf, caixa: [x, (topo + y * alto) / img.height, Math.min(1 - x, cw), (Math.min(1 - y, ch) * alto) / img.height] }];
  });
}

/** Faixa de pedestre apagada (experimental). Devolve a candidata mais forte acima do corte. */
async function acharFaixa(img) {
  // em pé, olha só o quadrado de baixo, onde está a rua; deitado, a foto inteira
  const alto = Math.min(img.height, img.width), topo = img.height - alto;
  const esc = LADO / Math.max(img.width, alto), w = img.width * esc, h = alto * esc;
  const dx = (LADO - w) / 2, dy = (LADO - h) / 2;
  telaDet.fillStyle = 'rgb(114,114,114)'; telaDet.fillRect(0, 0, LADO, LADO);
  telaDet.drawImage(img, 0, topo, img.width, alto, dx, dy, w, h);
  const { notas, caixas } = await faixa.run({ images: tensor(telaDet, LADO, [0, 0, 0], [1, 1, 1]) });
  let m = -1, conf = LIMIAR_FAIXA;
  notas.data.forEach((v, i) => { if (v >= conf) { conf = v; m = i; } });
  if (m < 0) return null;
  const [cx, cy, cw, ch] = caixas.data.subarray(m * 4, m * 4 + 4);
  const x = Math.max(0, ((cx - cw / 2) * LADO - dx) / w), y = Math.max(0, ((cy - ch / 2) * LADO - dy) / h);
  const larg = Math.min(1 - x, (cw * LADO) / w), alt = Math.min(1 - y, (ch * LADO) / h);
  return { tipo: 'faixa', conf, caixa: [x, (topo + y * alto) / img.height, larg, (alt * alto) / img.height] };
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
  return sessao.run({ images: tensor(telaDet, LADO, [0, 0, 0], [1, 1, 1]) });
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

/** Placa de trânsito danificada (experimental). Olha cada placa achada e devolve a de maior chance de dano. */
async function acharPlacaDanificada(img) {
  const { notas, caixas } = await rodarEsticada(placa, img);
  const candidatas = [...notas.data.keys()].filter((i) => notas.data[i] >= LIMIAR_PLACA)
    .sort((a, b) => notas.data[b] - notas.data[a]);
  const vistas = [];
  let melhor = null;
  for (const i of candidatas) {
    const [cx, cy, cw, ch] = caixas.data.subarray(i * 4, i * 4 + 4);
    const q = [Math.max(cx - cw / 2, 0), Math.max(cy - ch / 2, 0), Math.min(cx + cw / 2, 1), Math.min(cy + ch / 2, 1)];
    if (vistas.some((o) => sobreposicao(q, o) >= 0.5)) continue; // a mesma placa de novo
    vistas.push(q);
    // recorte com 15% de folga, como no treino
    const mx = (q[2] - q[0]) * MARGEM_PLACA, my = (q[3] - q[1]) * MARGEM_PLACA;
    const x1 = Math.floor(Math.max(q[0] - mx, 0) * img.width), y1 = Math.floor(Math.max(q[1] - my, 0) * img.height);
    const x2 = Math.min(Math.floor(Math.min(q[2] + mx, 1) * img.width) + 1, img.width);
    const y2 = Math.min(Math.floor(Math.min(q[3] + my, 1) * img.height) + 1, img.height);
    telaPlaca.drawImage(img, x1, y1, x2 - x1, y2 - y1, 0, 0, LADO_RECORTE, LADO_RECORTE);
    const { dano } = await estadoPlaca.run({ images: tensor(telaPlaca, LADO_RECORTE, [0, 0, 0], [1, 1, 1]) });
    const conf = dano.data[0];
    if (conf >= LIMIAR_DANO && conf > (melhor?.conf ?? 0)) melhor = { tipo: 'placa', conf, caixa: [q[0], q[1], q[2] - q[0], q[3] - q[1]] };
  }
  return melhor;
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

/** Chance de ser entulho, pela cabeça treinada sobre o vetor do cena.onnx (public/modelos/cena-entulho.json). */
function chanceDeEntulho(e, norma) {
  const { classes, escala, pesos, vies } = ehEntulho;
  const s = pesos.map((linha, c) => vies[c] + (escala * linha.reduce((acc, w, i) => acc + w * e[i], 0)) / norma);
  const topo = Math.max(...s), p = s.map((x) => Math.exp(x - topo));
  return p[classes.indexOf('entulho')] / p.reduce((a, b) => a + b);
}

/** Lixo, entulho ou mato (só o mais provável) e os tipos novos, que são julgados um a um. */
async function classificarCena(img) {
  const melhor = {}, dosNovos = {};
  let entulhado = 0;
  for (const [x, y, m] of recortes(img)) {
    telaCena.drawImage(img, x, y, m, m, 0, 0, LADO_CENA, LADO_CENA);
    const e = (await cena.run({ pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
    const norma = Math.hypot(...e);
    entulhado = Math.max(entulhado, chanceDeEntulho(e, norma));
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
    const e = (await cena.run({ pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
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

async function atender({ id, acao, imagem }) {
  try {
    if (acao === 'carregar') {
      const lido = [0, 0, 0, 0, 0, 0, 0, 0, 0], total = 122.7e6; // tamanho somado dos nove modelos
      const avisar = (i) => (n) => { lido[i] = n; self.postMessage({ progresso: Math.min(1, lido.reduce((a, b) => a + b) / total) }); };
      const [a, b, c, d, g, h, i, v, l, f, n, t] = await Promise.all([
        baixar('/modelos/vias.onnx', avisar(0)), baixar('/modelos/cena.onnx', avisar(1)),
        baixar('/modelos/faixa.onnx', avisar(2)), baixar('/modelos/cidade.onnx', avisar(3)),
        baixar('/modelos/placa.onnx', avisar(4)), baixar('/modelos/placa-estado.onnx', avisar(5)),
        baixar('/modelos/entulho.onnx', avisar(6)), baixar('/modelos/veiculo.onnx', avisar(7)),
        baixar('/modelos/lombada.onnx', avisar(8)),
        fetch('/modelos/cena.json').then((r) => r.json()),
        fetch('/modelos/cena-novos.json').then((r) => r.json()),
        fetch('/modelos/cena-entulho.json').then((r) => r.json()),
      ]);
      frases = f;
      novos = n;
      ehEntulho = t;
      vias = await ort.InferenceSession.create(a, { executionProviders: ['wasm'] });
      cena = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] });
      faixa = await ort.InferenceSession.create(c, { executionProviders: ['wasm'] });
      cidade = await ort.InferenceSession.create(d, { executionProviders: ['wasm'] });
      placa = await ort.InferenceSession.create(g, { executionProviders: ['wasm'] });
      estadoPlaca = await ort.InferenceSession.create(h, { executionProviders: ['wasm'] });
      entulho = await ort.InferenceSession.create(i, { executionProviders: ['wasm'] });
      veiculo = await ort.InferenceSession.create(v, { executionProviders: ['wasm'] });
      lombada = await ort.InferenceSession.create(l, { executionProviders: ['wasm'] });
      rosto ??= await ort.InferenceSession.create('/modelos/rosto.onnx', { executionProviders: ['wasm'] });
      placaCarro ??= await ort.InferenceSession.create('/modelos/placa-carro.onnx', { executionProviders: ['wasm'] });
      self.postMessage({ id, ok: true });
    } else if (acao === 'rostos') { // tudo o que se borra: rostos e placas de veículos
      const caixas = [...await acharRostos(imagem), ...await acharPlacasDeCarro(imagem)];
      imagem.close();
      self.postMessage({ id, ok: caixas });
    } else {
      const t = performance.now();
      const doAsfalto = await detectar(vias, imagem, VIAS);
      const buraco = doAsfalto.find((a) => a.tipo === 'buraco');
      let rachadura = doAsfalto.find((a) => a.tipo === 'rachadura');
      if (rachadura && await ehParalelepipedo(imagem)) rachadura = undefined;
      const daCena = await classificarCena(imagem);
      // o detector de entulho só entra quando a cena não mostrou lixo nem entulho
      const distante = daCena.some((a) => a.tipo === 'lixo' || a.tipo === 'entulho') ? [] : await detectar(entulho, imagem, ENTULHO);
      // a ordem importa: a tela da câmera destaca o primeiro achado
      const achados = [buraco, ...daCena, ...distante, await acharFaixa(imagem),
        ...await detectar(lombada, imagem, LOMBADA), rachadura,
        ...await detectar(cidade, imagem, CIDADE), await acharPlacaDanificada(imagem)].filter(Boolean);
      imagem.close();
      self.postMessage({ id, ok: { achados, ms: Math.round(performance.now() - t) } });
    }
  } catch (e) { self.postMessage({ id, erro: String(e?.message || e) }); }
}
