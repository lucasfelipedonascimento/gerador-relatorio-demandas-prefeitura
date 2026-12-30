/** Peças dos apps de celular, copiadas do app que já existe (public/js/ui.js). */
import { html } from './html.js';

const tracado = (conteudo, tamanho = 24) => html`<svg width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${conteudo}</svg>`;

export const icones = {
  voltar: tracado(html`<path d="m15 5-7 7 7 7"/>`),
  seguir: tracado(html`<path d="m9 5 7 7-7 7"/>`, 20),
  camera: tracado(html`<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.4"/>`, 25),
  pino: tracado(html`<path d="M12 21.5s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="9.5" r="2.5"/>`),
  documento: tracado(html`<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/>`),
  suporte: tracado(html`<rect x="8" y="2.5" width="8" height="14" rx="1.8"/><path d="M12 16.5v4M7 20.5h10"/>`),
  raio: tracado(html`<path d="M13 3 6 13h5l-1 8 7-11h-5z"/>`),
  olho: tracado(html`<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>`),
  mudo: tracado(html`<path d="M4 10v4h3l4 3V7l-4 3zM15 10l5 5M20 10l-5 5"/>`),
};

export const logo = html`<svg width="40" height="40" viewBox="8 8 80 80" aria-hidden="true"><path d="M14.5 53.2 27.2 40.5 41 54.3 70.6 18.6 82.4 27.8 48.6 77.4Q42.6 84.6 35.6 77.4z" fill="#fff" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M45 66 74.5 26.5" fill="none" stroke="#1546d6" stroke-width="2.6" stroke-dasharray="7 5.5" stroke-dashoffset="-3"/><path d="M25.5 53.5 36 64" fill="none" stroke="#1546d6" stroke-width="3" stroke-dasharray="6 5"/><circle cx="42" cy="25" r="10.5" fill="#ffb81c"/></svg>`;

export const topo = (voltarPara, titulo) => html`
<header class="topo"><a class="voltar" href="${voltarPara}" aria-label="Voltar">${icones.voltar}</a>${titulo}</header>`;

export const linha = (href, icone, titulo, detalhe) => html`
<li><a href="${href}"><span class="quadrado">${icone}</span><span class="duas"><b>${titulo}</b><span>${detalhe}</span></span>${icones.seguir}</a></li>`;
