/** "Preencher sem mapear", com os mesmos campos do app atual. */
import { html } from '../../html.js';
import { BAIRROS, TIPOS } from '../../../dominio/tipos.js';
import { topo } from '../../celular.js';

const campo = (rotulo, nome, extra = '') => html`
<label class="campo">${rotulo}<input name="${nome}" ${extra}></label>`;
const lista = (rotulo, nome, opcoes) => html`
<label class="campo">${rotulo}<select name="${nome}">${opcoes.map(([valor, texto]) => html`<option value="${valor}">${texto}</option>`)}</select></label>`;

export default () => html`
${topo('#/cidadao', 'Preencher sem mapear')}
<div class="corpo moldura"><h1 class="titulo">Quem está solicitando?</h1>
<form class="formulario" data-acao="enviar">
${campo('Nome completo', 'nome')}
<div class="dois">${campo('CPF', 'cpf', html`inputmode="numeric" placeholder="000.000.000-00"`)}
${campo('WhatsApp', 'whatsapp', html`inputmode="tel" placeholder="(83) 90000-0000"`)}</div>
${lista('Problema', 'tipo', Object.entries(TIPOS).map(([id, t]) => [id, t.nome]))}
${campo('Endereço com número', 'rua', html`placeholder="Rua e número" required`)}
${lista('Bairro', 'bairro', BAIRROS.map((b) => [b, b]))}
<label class="campo">Descreva sua demanda<textarea name="descricao"></textarea></label>
<label class="arquivo"><span>Adicionar foto do problema</span><input type="file" name="imagem" accept="image/*"></label>
<button type="submit" class="acao">Enviar à Prefeitura</button></form></div>`;
