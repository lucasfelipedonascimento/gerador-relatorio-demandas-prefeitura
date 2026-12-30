import { html } from './html.js';
import { SITUACOES } from '../dominio/situacoes.js';

export const cabecalho = (titulo, subtitulo, acoes = '') => html`
<header class="cabecalho"><div><h1>${titulo}</h1><p class="suave">${subtitulo}</p></div><div class="botoes">${acoes}</div></header>`;

export const cartao = (titulo, conteudo, nota = '') => html`
<section class="cartao">${titulo ? html`<div class="cartao-topo"><h2>${titulo}</h2><span class="nota">${nota}</span></div>` : ''}${conteudo}</section>`;

export const numero = (valor, rotulo, detalhe = '', tom = 'recebida') => html`
<div class="numero tom-${tom}"><strong>${valor}</strong><span>${rotulo}</span><small>${detalhe}</small></div>`;

export const selo = (situacao) => html`<span class="selo selo-${situacao}">${SITUACOES[situacao] ?? situacao}</span>`;

export const tabela = (colunas, linhas, vazio = 'Nada por aqui.') => (linhas.length
  ? html`<div class="rolagem"><table><thead><tr>${colunas.map((c) => html`<th>${c}</th>`)}</tr></thead>
<tbody>${linhas.map((l) => html`<tr>${l.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`
  : html`<p class="suave">${vazio}</p>`);

export const botao = (texto, acao, dados = {}, classe = '') => html`
<button type="button" class="botao ${classe}" data-acao="${acao}" ${Object.entries(dados).map(([k, v]) => html`data-${k}="${v}" `)}>${texto}</button>`;

export const link = (texto, href, classe = 'botao') => html`<a class="${classe}" href="${href}">${texto}</a>`;

export const campo = (rotulo, nome, { tipo = 'text', valor = '', obrigatorio = false } = {}) => html`
<label class="campo">${rotulo}<input name="${nome}" type="${tipo}" value="${valor}" ${obrigatorio ? 'required' : ''}></label>`;

export const escolha = (rotulo, nome, opcoes, atual = '') => html`
<label class="campo">${rotulo}<select name="${nome}">${opcoes.map(([valor, texto]) =>
    html`<option value="${valor}" ${valor === atual ? 'selected' : ''}>${texto}</option>`)}</select></label>`;

export const formulario = (acao, ocultos, conteudo, enviar) => html`
<form class="formulario" data-acao="${acao}">${Object.entries(ocultos).map(([k, v]) =>
    html`<input type="hidden" name="${k}" value="${v}">`)}${conteudo}<button type="submit" class="botao primario">${enviar}</button></form>`;

export const barra = (rotulo, valor, maximo) => html`
<div class="barra"><span>${rotulo}</span><i><b style="width:${Math.round((100 * valor) / (maximo || 1))}%"></b></i><strong>${valor}</strong></div>`;
