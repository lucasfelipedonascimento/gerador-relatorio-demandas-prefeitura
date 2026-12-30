import { html } from '../../html.js';
import { fotoDeExemplo, mapa } from '../../ilustracoes.js';
import { ehDaPrefeitura, nomeDoTipo, responsavelPeloTipo } from '../../../dominio/tipos.js';
import { topo } from '../../celular.js';
import { ACHADOS } from './locais.js';

const cartaoDoAchado = (achado, indice) => {
  const orgao = responsavelPeloTipo(achado.tipo);
  return html`<label class="bloco ocorrencia">${fotoDeExemplo(nomeDoTipo(achado.tipo))}
<span class="meio"><b>${indice + 1}. ${nomeDoTipo(achado.tipo)}</b><span>${achado.rua}</span>
<em class="orgao">${ehDaPrefeitura(orgao) ? 'Prefeitura' : orgao}</em></span>
<input type="checkbox" name="${achado.chave}" checked aria-label="Incluir ${nomeDoTipo(achado.tipo)}"></label>`;
};

export default () => html`
${topo('#/cidadao', 'Revisão')}
<div class="corpo">${mapa(ACHADOS)}
<h1 class="titulo">${ACHADOS[0].bairro}</h1><p class="suave">Desmarque o que não for problema.</p>
<form class="formulario" data-acao="enviarMapeamento">${ACHADOS.map(cartaoDoAchado)}
<button type="submit" class="acao">Enviar à Prefeitura</button></form></div>`;
