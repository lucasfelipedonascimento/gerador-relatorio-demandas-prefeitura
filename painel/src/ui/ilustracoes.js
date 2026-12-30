/** Desenhos no lugar das fotos e do mapa de verdade. */
import { html } from './html.js';

export const fotoDeExemplo = (descricao) => html`
<svg class="foto" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Foto de exemplo: ${descricao}">
<rect width="320" height="200" fill="#a9c6e8"/><path d="M0 50h110v34H0zM214 42h106v42H214z" fill="#efe3d0"/>
<path d="M0 84h320v116H0z" fill="#5a616b"/><ellipse cx="166" cy="146" rx="84" ry="28" fill="#1c2230"/></svg>`;

const MAPA = { latMin: -7.205, latMax: -7.09, lonMin: -34.89, lonMax: -34.828, largura: 600, altura: 320 };

const posicao = ({ lat, lon }) => [
  Math.round(((lon - MAPA.lonMin) / (MAPA.lonMax - MAPA.lonMin)) * MAPA.largura),
  Math.round(((MAPA.latMax - lat) / (MAPA.latMax - MAPA.latMin)) * MAPA.altura),
];

export const mapa = (pontos) => html`
<svg class="mapa" viewBox="0 0 ${MAPA.largura} ${MAPA.altura}" role="img" aria-label="Mapa ilustrativo com ${pontos.length} pontos">
<rect width="600" height="320" fill="#e4ecf8"/><path d="M540 0h60v320h-20z" fill="#b9d4ff"/>
<path d="M-10 90 610 50M-10 190 610 130M-10 280 610 230M130-10l60 340M300-10l40 340M450-10l50 340" stroke="#fff" stroke-width="8" fill="none"/>
${pontos.map((p) => { const [x, y] = posicao(p); return html`<circle cx="${x}" cy="${y}" r="5"/>`; })}</svg>`;
