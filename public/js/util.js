export const $ = (id) => document.getElementById(id);

/** Cria um elemento. Textos entram como textContent, nunca como HTML. */
export function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...filhos.flat().filter((f) => f !== null && f !== undefined && f !== false));
  return n;
}

export const TIPOS = {
  buraco: { nome: 'Buraco na via', curto: 'Buraco', cor: '#c2410c' },
  rachadura: { nome: 'Rachadura no asfalto', curto: 'Rachadura', cor: '#7d3a12', experimental: true },
  lixo: { nome: 'Lixo acumulado', curto: 'Lixo', cor: '#6d3fb0' },
  entulho: { nome: 'Entulho descartado', curto: 'Entulho', cor: '#8a4b2a' },
  mato: { nome: 'Mato alto', curto: 'Mato alto', cor: '#2b7a35' },
  bueiro: { nome: 'Bueiro aberto ou danificado', curto: 'Bueiro', cor: '#1a5fa8' },
  iluminacao: { nome: 'Iluminação pública com defeito', curto: 'Iluminação', cor: '#7a6200' },
  faixa: { nome: 'Faixa de pedestre apagada', curto: 'Faixa apagada', cor: '#a3195b', experimental: true },
  linha: { nome: 'Linha da rua com pintura apagada', curto: 'Linha apagada', cor: '#6b5300', experimental: true },
  ciclofaixa: { nome: 'Ciclofaixa com pintura apagada', curto: 'Ciclofaixa apagada', cor: '#a8321f', experimental: true },
  lombada: { nome: 'Lombada com pintura apagada', curto: 'Lombada apagada', visto: 'Lombada', cor: '#0f6b6b', experimental: true },
  semaforo: { nome: 'Pedido de instalação de semáforo', curto: 'Novo semáforo', cor: '#b01e1e' },
  sinalizacao: { nome: 'Pedido de sinalização (placa, faixa ou lombada)', curto: 'Nova sinalização', cor: '#3b4cc0' },
  pichacao: { nome: 'Pichação', curto: 'Pichação', cor: '#8b1f8f', experimental: true },
  placa: { nome: 'Placa de trânsito vandalizada, suja ou danificada', curto: 'Placa vandalizada', cor: '#0d5c86', experimental: true },
  calcamento: { nome: 'Rua sem calçamento', curto: 'Sem calçamento', cor: '#9a6a2f', experimental: true },
  calcada: { nome: 'Calçada quebrada ou inexistente', curto: 'Calçada', cor: '#5b5f97' },
  poda: { nome: 'Árvore caída ou galhos para coleta', curto: 'Poda/galhos', cor: '#4d6b1f', experimental: true },
  alagamento: { nome: 'Alagamento ou água acumulada', curto: 'Alagamento', cor: '#0b6e99', experimental: true },
  esgoto: { nome: 'Vazamento de água ou esgoto', curto: 'Vazamento/esgoto', cor: '#5a4a3a' },
  outro: { nome: 'Outro problema', curto: 'Outro', cor: '#4a5560' },
};

/** Tipos que a IA contorna em cores: a cor (a mesma de tinta.js), o nome na lista de cores, o que é e a frase da revisão. */
export const CONTORNOS = {
  entulho: { cor: '#ff8a1f', nome: 'Entulho', oque: 'Restos de obra jogados na rua', visto: 'Restos de obra no chão' },
  lixo: { cor: '#ff50d8', nome: 'Lixo', oque: 'Sacos, caixas e restos acumulados', visto: 'Sacos, caixas e restos' },
  poda: { cor: '#35d0ff', nome: 'Galhos', oque: 'Monte no chão, para coleta de poda', visto: 'Monte no chão para coleta' },
  pichacao: { cor: '#a98bff', nome: 'Pichação e grafite', oque: 'Escrita ou desenho em muro e parede', visto: 'Escrita ou desenho na parede' },
  mato: { cor: '#a6f03c', nome: 'Mato alto', oque: 'Mato que cresceu na calçada ou no terreno', visto: 'Mato crescido' },
};
/** `naoE`: a pessoa disse que a IA errou e que não é problema. Fica fora do documento. */
export const NAO_E = { material: 'Material de obra', nada: 'Nenhum' };

/**
 * A IA acha a lombada, mas não sabe se a tinta está gasta: quem responde é a pessoa, na revisão.
 * `pintura`: 'conferir' (ainda sem resposta, fica fora do documento), 'apagada' ou 'boa'.
 */
export const nomeDe = (o) => (o.naoE === 'material' ? 'Material de obra' : o.naoE ? 'Não é problema' : o.pintura === 'conferir' ? 'Lombada' : o.pintura === 'boa' ? 'Lombada com pintura boa' : TIPOS[o.tipo].nome);

export const digitos = (v) => (v || '').replace(/\D/g, '');
export const formatarCep = (c) => digitos(c).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const dataHora = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const data = (t) => new Date(t).toLocaleDateString('pt-BR');

/** Distância em metros (aproximação plana, exata o bastante dentro da cidade). */
export function metros(aLat, aLon, bLat, bLon) {
  const x = (aLon - bLon) * Math.cos((aLat * Math.PI) / 180);
  return Math.hypot(aLat - bLat, x) * 111195;
}

export function textoEndereco(e, { cep = true } = {}) {
  if (!e || !e.rua) return '';
  return [e.rua, e.numero ? `próximo ao nº ${e.numero}` : '', e.bairro, cep && e.cep ? `CEP ${formatarCep(e.cep)}` : '']
    .filter(Boolean).join(', ');
}

export const canvasParaBlob = (c, q = 0.75) => new Promise((ok, falha) =>
  c.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível gerar a imagem.'))), 'image/jpeg', q));

export async function carregarImagem(blob) {
  try { return await createImageBitmap(blob); } catch (_) { /* navegadores antigos: tenta <img> */ }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { URL.revokeObjectURL(url); }
}

/** Reduz a imagem e destaca cada caixa (0 a 1) do que foi encontrado. */
export async function comprimir(blob, maxPx, q, caixas = []) {
  const img = await carregarImagem(blob);
  const esc = Math.min(1, maxPx / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  g.lineWidth = Math.max(2, c.width / 200); g.strokeStyle = '#ffb81c';
  for (const [x, y, w, h] of caixas) g.strokeRect(x * c.width, y * c.height, w * c.width, h * c.height);
  return canvasParaBlob(c, q);
}

/** Transforma cada caixa (0 a 1) num mosaico grosso, que não dá para desfazer. folga aumenta a caixa. */
export function pixelar(canvas, caixas, folga = 0) {
  const g = canvas.getContext('2d'), L = canvas.width, A = canvas.height;
  for (const [cx, cy, cw, ch] of caixas) {
    const x = Math.max(0, Math.floor((cx - cw * folga) * L)), y = Math.max(0, Math.floor((cy - ch * folga) * A));
    const w = Math.min(L, Math.ceil((cx + cw * (1 + folga)) * L)) - x, h = Math.min(A, Math.ceil((cy + ch * (1 + folga)) * A)) - y;
    if (w < 1 || h < 1) continue;
    const bloco = Math.max(6, Math.max(w, h) / 8);
    const pouco = document.createElement('canvas');
    pouco.width = Math.max(1, Math.round(w / bloco)); pouco.height = Math.max(1, Math.round(h / bloco));
    pouco.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, pouco.width, pouco.height);
    g.imageSmoothingEnabled = false;
    g.drawImage(pouco, 0, 0, pouco.width, pouco.height, x, y, w, h);
    g.imageSmoothingEnabled = true;
  }
  return canvas;
}

/** Uma foto (arquivo ou blob) desenhada num canvas, com o maior lado limitado. */
export async function emCanvas(blob, maxPx = 1600) {
  const img = await carregarImagem(blob);
  const esc = Math.min(1, maxPx / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  return c;
}
