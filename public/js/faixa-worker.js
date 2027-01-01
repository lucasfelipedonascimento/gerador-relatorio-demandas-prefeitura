/** Completa a faixa de um lado ao outro da rua, à parte: a conta é demorada e a câmera e os modelos não esperam por ela. */
import { N, SUMIDAS, pintar } from '/js/tinta.js';
import { completarFaixa } from '/js/faixa-inteira.js';
import { lerPiso } from '/js/pintura.js';

const LADO_MARCA = 960, TEM = [95, 207, 106], FALTA = [192, 23, 155], CONTORNO = '#005aff';

/** d: o que ia-worker.js juntou. Devolve { tinta, caixa, marca } ou nulo, se vale a medição do recorte. */
function completar(d) {
  const listras = completarFaixa({ ...d, ...lerPiso(d.pintura, d.w, d.h) });
  if (!listras) return null;
  const faltam = listras.filter((l) => l.sumiu).length;
  if (faltam > d.tinta.faltam && faltam < SUMIDAS) return null; // uma só que o recorte não viu faltar: pouco para acreditar
  const quadrado = new OffscreenCanvas(d.w, d.h), q = quadrado.getContext('2d'), img = q.createImageData(d.w, d.h);
  for (const l of listras) for (let j = 0; j < l.i.length; j++) img.data.set([...(l.tem?.[j] ? TEM : FALTA), 165], 4 * l.i[j]);
  q.putImageData(img, 0, 0);
  q.strokeStyle = CONTORNO; q.lineWidth = Math.max(2, d.w / 400);
  let x0 = d.w, y0 = d.h, x1 = 0, y1 = 0;
  for (const { cantos } of listras) {
    q.beginPath(); cantos.forEach(([x, y]) => q.lineTo(x, y)); q.closePath(); q.stroke();
    for (const [x, y] of cantos) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  [x0, x1] = [Math.max(0, x0), Math.min(d.w, x1)]; [y0, y1] = [Math.max(0, y0), Math.min(d.h, y1)];
  const esc = Math.min(1, LADO_MARCA / Math.max(d.w, d.alto)), topo = d.alto - d.h;
  const tela = new OffscreenCanvas(Math.round(d.w * esc), Math.round(d.alto * esc)), g = tela.getContext('2d');
  for (const { mapa, recorte } of d.outras) { // as demais faixas gastas da foto ficam com a medição do recorte
    const p = new OffscreenCanvas(N, N);
    p.getContext('2d').putImageData(new ImageData(pintar(mapa), N, N), 0, 0);
    g.drawImage(p, ...recorte.map((v) => v * d.escala * esc));
  }
  g.drawImage(quadrado, 0, topo * esc, d.w * esc, d.h * esc);
  const tintas = listras.map((l) => l.tinta);
  return {
    tela, caixa: [x0 / d.w, (topo + y0) / d.alto, (x1 - x0) / d.w, (y1 - y0) / d.alto],
    tinta: { ...d.tinta, media: tintas.reduce((a, b) => a + b) / tintas.length, pior: Math.min(...tintas), listras: listras.length, faltam, longe: false },
  };
}

self.onmessage = async ({ data: { id, entrada } }) => {
  try {
    const r = completar(entrada);
    self.postMessage({ id, ok: r && { tinta: r.tinta, caixa: r.caixa, marca: await r.tela.convertToBlob({ type: 'image/png' }) } });
  } catch (e) { self.postMessage({ id, erro: String(e?.message || e) }); }
};
