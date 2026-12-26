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
  lixo: { nome: 'Lixo acumulado', curto: 'Lixo', cor: '#6d3fb0' },
  entulho: { nome: 'Entulho descartado', curto: 'Entulho', cor: '#8a4b2a' },
  mato: { nome: 'Mato alto', curto: 'Mato alto', cor: '#2b7a35' },
  bueiro: { nome: 'Bueiro aberto ou danificado', curto: 'Bueiro', cor: '#1a5fa8' },
  iluminacao: { nome: 'Iluminação pública com defeito', curto: 'Iluminação', cor: '#7a6200' },
  outro: { nome: 'Outro problema', curto: 'Outro', cor: '#4a5560' },
};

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

async function carregarImagem(blob) {
  try { return await createImageBitmap(blob); } catch (_) { /* navegadores antigos: tenta <img> */ }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.src = url; await img.decode(); return img;
  } finally { URL.revokeObjectURL(url); }
}

/** Reduz a imagem e, se houver caixa (0 a 1), destaca o problema encontrado. */
export async function comprimir(blob, maxPx, q, caixa = null) {
  const img = await carregarImagem(blob);
  const esc = Math.min(1, maxPx / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  if (img.close) img.close();
  if (caixa) {
    g.lineWidth = Math.max(2, c.width / 200); g.strokeStyle = '#ffb81c';
    g.strokeRect(caixa[0] * c.width, caixa[1] * c.height, caixa[2] * c.width, caixa[3] * c.height);
  }
  return canvasParaBlob(c, q);
}
