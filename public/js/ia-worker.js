/** Roda os modelos fora da tela principal, para a câmera não travar. */
import * as ort from '/vendor/ort/ort.wasm.min.mjs';

ort.env.wasm.wasmPaths = '/vendor/ort/';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;

const LADO = 640, LADO_CENA = 224;
const MEDIA = [0.48145466, 0.4578275, 0.40821073], DESVIO = [0.26862954, 0.26130258, 0.27577711];
const LIMIAR_CENA = 0.6;
// cortes escolhidos nas fotos de validação do treino, na ordem das classes de cada modelo
const VIAS = { tipos: ['buraco', 'rachadura'], cortes: [0.5, 0.6], soRua: true };
const CIDADE = { tipos: ['pichacao', 'placa'], cortes: [0.7, 0.7], soRua: false };
const LIMIAR_FAIXA = 0.8; // experimental: corte escolhido nas fotos de validação do treino

let vias, cidade, cena, frases, rosto, faixa;
const LIMIAR_ROSTO = 0.5; // baixo de propósito: borrar um pouco a mais custa menos que mostrar um rosto
const telaDet = new OffscreenCanvas(LADO, LADO).getContext('2d', { willReadFrequently: true });
const telaCena = new OffscreenCanvas(LADO_CENA, LADO_CENA).getContext('2d', { willReadFrequently: true });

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

/** Recortes quadrados encostados na base da imagem, onde ficam a rua e a calçada. */
function recortes({ width: w, height: h }) {
  const m = Math.min(w, h), y = h - m;
  return w > 1.15 * h ? [[0, y, m], [(w - m) / 2, y, m], [w - m, y, m]] : [[0, y, m]];
}

async function classificarCena(img) {
  const melhor = {};
  for (const [x, y, m] of recortes(img)) {
    telaCena.drawImage(img, x, y, m, m, 0, 0, LADO_CENA, LADO_CENA);
    const e = (await cena.run({ pixel_values: tensor(telaCena, LADO_CENA, MEDIA, DESVIO) })).image_embeds.data;
    const norma = Math.hypot(...e);
    const s = frases.emb.map((f) => 100 * f.reduce((acc, fx, i) => acc + fx * e[i], 0) / norma);
    const topo = Math.max(...s), p = s.map((x2) => Math.exp(x2 - topo)), total = p.reduce((a, b) => a + b);
    const soma = {};
    p.forEach((v, i) => { soma[frases.classes[i]] = (soma[frases.classes[i]] || 0) + v / total; });
    for (const k of Object.keys(soma)) melhor[k] = Math.max(melhor[k] || 0, soma[k]);
  }
  delete melhor.nada;
  // lixo e entulho se confundem: fica só o mais provável
  const [tipo, conf] = Object.entries(melhor).sort((a, b) => b[1] - a[1])[0];
  return conf >= LIMIAR_CENA ? { tipo, conf, caixa: null } : null;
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
      const lido = [0, 0, 0, 0], total = 55.1e6; // tamanho somado dos quatro modelos
      const avisar = (i) => (n) => { lido[i] = n; self.postMessage({ progresso: Math.min(1, lido.reduce((a, b) => a + b) / total) }); };
      const [a, b, c, d, f] = await Promise.all([
        baixar('/modelos/vias.onnx', avisar(0)), baixar('/modelos/cena.onnx', avisar(1)),
        baixar('/modelos/faixa.onnx', avisar(2)), baixar('/modelos/cidade.onnx', avisar(3)),
        fetch('/modelos/cena.json').then((r) => r.json()),
      ]);
      frases = f;
      vias = await ort.InferenceSession.create(a, { executionProviders: ['wasm'] });
      cena = await ort.InferenceSession.create(b, { executionProviders: ['wasm'] });
      faixa = await ort.InferenceSession.create(c, { executionProviders: ['wasm'] });
      cidade = await ort.InferenceSession.create(d, { executionProviders: ['wasm'] });
      rosto ??= await ort.InferenceSession.create('/modelos/rosto.onnx', { executionProviders: ['wasm'] });
      self.postMessage({ id, ok: true });
    } else if (acao === 'rostos') {
      const caixas = await acharRostos(imagem);
      imagem.close();
      self.postMessage({ id, ok: caixas });
    } else {
      const t = performance.now();
      const doAsfalto = await detectar(vias, imagem, VIAS);
      const buraco = doAsfalto.find((a) => a.tipo === 'buraco'), rachadura = doAsfalto.find((a) => a.tipo === 'rachadura');
      // a ordem importa: a tela da câmera destaca o primeiro achado
      const achados = [buraco, await classificarCena(imagem), await acharFaixa(imagem), rachadura,
        ...await detectar(cidade, imagem, CIDADE)].filter(Boolean);
      imagem.close();
      self.postMessage({ id, ok: { achados, ms: Math.round(performance.now() - t) } });
    }
  } catch (e) { self.postMessage({ id, erro: String(e?.message || e) }); }
}
