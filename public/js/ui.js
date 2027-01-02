/** Peças de interface usadas por várias telas. */
import { $, CONTORNOS, el } from '/js/util.js';

/** Converte um SVG escrito no código (nunca dados do usuário) em elemento. */
export function svg(texto) {
  const t = document.createElement('template');
  t.innerHTML = texto.trim();
  return t.content.firstElementChild;
}

const ICONES = {
  voltar: '<path d="m15 5-7 7 7 7"/>',
  seguir: '<path d="m9 5 7 7-7 7"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
  pino: '<path d="M12 21.5s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>',
  documento: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/>',
  celular: '<rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M12 7v6m-2.6-2.4L12 13.2l2.6-2.6"/>',
  suporte: '<rect x="8" y="2.5" width="8" height="14" rx="1.8"/><path d="M12 16.5v4M7 20.5h10"/>',
  raio: '<path d="M13 3 6 13h5l-1 8 7-11h-5z"/>',
  mudo: '<path d="M4 10v4h3l4 3V7l-4 3zM15 10l5 5M20 10l-5 5"/>',
  olho: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  nao: '<circle cx="12" cy="12" r="9"/><path d="m6 18 12-12"/>',
};

export const icone = (nome, t = 24, s = 2.2) => svg(`<svg width="${t}" height="${t}" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round">${ICONES[nome]}</g></svg>`);

/** Símbolo do Rua em Dia: a rua em forma de "certo" com o sol em cima. */
export const logo = (t = 40, { rua = '#fff', faixa = '#1546d6', sol = '#ffb81c' } = {}) => svg(`<svg width="${t}" height="${t}" viewBox="8 8 80 80" aria-hidden="true"><path d="M14.5 53.2 27.2 40.5 41 54.3 70.6 18.6 82.4 27.8 48.6 77.4Q42.6 84.6 35.6 77.4z" fill="${rua}" stroke="${rua}" stroke-width="3" stroke-linejoin="round"/><path d="M45 66 74.5 26.5" fill="none" stroke="${faixa}" stroke-width="2.6" stroke-dasharray="7 5.5" stroke-dashoffset="-3"/><path d="M25.5 53.5 36 64" fill="none" stroke="${faixa}" stroke-width="3" stroke-dasharray="6 5"/><circle cx="42" cy="25" r="10.5" fill="${sol}"/></svg>`);

export const voltar = (href, classe = '') => el('a', { class: `voltar ${classe}`, href, 'aria-label': 'Voltar' }, icone('voltar'));
export const topo = (href, texto) => el('header', { class: 'topo' }, voltar(href), texto);
export const botao = (texto, props = {}, classe = '') => el(props.href ? 'a' : 'button',
  { class: `botao ${classe}`, ...(props.href ? {} : { type: 'button' }), ...props }, texto);

let relogio = 0;
export function avisar(texto, ms = 2800) {
  const caixa = $('aviso');
  caixa.replaceChildren(el('span', {}, texto));
  clearTimeout(relogio);
  relogio = setTimeout(() => caixa.replaceChildren(), ms);
}

/** Folha que sobe do rodapé. fechar() a remove. */
export function folha(...conteudo) {
  const d = el('dialog', {}, ...conteudo);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
  return d;
}

/** O que cada cor do contorno significa, por cima da tela aberta. */
export function folhaDeCores() {
  const d = folha(el('div', { class: 'cores' }, el('h2', {}, 'O que cada cor significa'),
    el('ul', {}, Object.values(CONTORNOS).map((c) => el('li', {}, el('i', { style: `background:${c.cor}` }), el('span', { class: 'duas' }, el('b', {}, c.nome), el('span', {}, c.oque))))),
    el('h3', {}, 'O que a IA não deve marcar'),
    el('ul', { class: 'nao' }, ['Areia, brita e tijolo de obra', 'Galho na árvore e jardim cuidado', 'Desenho de placa e letreiro de loja', 'Tatuagem em pessoas'].map((t) => el('li', {}, icone('nao', 22, 2), t))),
    el('p', { class: 'suave' }, 'Se ela marcar por engano, corrija na revisão.'),
    botao('Fechar', { onclick: () => d.close() })));
  return d;
}

export const ir = (rota) => { location.hash = rota; };
