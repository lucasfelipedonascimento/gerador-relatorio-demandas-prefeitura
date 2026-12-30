/** Mapa ilustrativo do bairro: quarteirões de enfeite e um pino por problema. */
import { html } from '../../html.js';
import { nomeDoTipo } from '../../../dominio/tipos.js';
import { enderecoDoMapa, grupoDe } from './grupos.js';

const LARGURA = 800;
const ALTURA = 540;
const MARGEM = 46;

/** Número de 0 a 1 que parece sorteado, mas é sempre o mesmo para o mesmo chamado. */
function sorteio(id, sal) {
  let n = Math.imul(Number(id.slice(-5)) ^ sal, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

/** A posição é ilustrativa: espalha os chamados para os pinos não ficarem uns sobre os outros. */
const projetar = ({ id }) => [
  Math.round(MARGEM + sorteio(id, 7) * (LARGURA - 2 * MARGEM)),
  Math.round(MARGEM + sorteio(id, 7919) * (ALTURA - 2 * MARGEM)),
];

const quarteiroes = Array.from({ length: 30 }, (_, i) => {
  const [coluna, linha] = [i % 6, Math.floor(i / 6)];
  const praca = i === 8 || i === 21;
  return html`<rect class="${praca ? 'praca' : 'quadra'}" x="${coluna * 138 - 14}" y="${linha * 112 - 6}" width="122" height="98" rx="10"/>`;
});

export function mapaDoBairro({ bairro, filtro, visiveis, destacadas, escolhida }) {
  const comuns = visiveis.filter((s) => !destacadas.includes(s));
  const pino = (s, indice) => {
    const [x, y] = projetar(s);
    return html`<a href="${enderecoDoMapa(bairro, filtro, s.id)}" class="pino grupo-${grupoDe(s)} ${s === escolhida ? 'escolhido' : ''}" aria-label="${indice + 1}: ${nomeDoTipo(s.tipo)}">
<g transform="translate(${x} ${y})"><circle r="15"/><text y="5">${indice + 1}</text></g></a>`;
  };
  return html`<svg class="mapa-bairro" viewBox="0 0 ${LARGURA} ${ALTURA}" role="group" aria-label="Mapa ilustrativo de ${bairro}, ${visiveis.length} problemas">
<rect class="chao" width="${LARGURA}" height="${ALTURA}"/>${quarteiroes}
<path class="avenida" d="M-20 330 820 214M262-20 330 560"/>
${comuns.map((s) => { const [x, y] = projetar(s); return html`<circle class="ponto grupo-${grupoDe(s)}" cx="${x}" cy="${y}" r="6"/>`; })}
${destacadas.map(pino).reverse()}</svg>`;
}
