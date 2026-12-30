/** A parada que a equipe está atendendo: onde é e o que falta fazer. */
import { html } from '../../html.js';
import { botao, campo, formulario, selo } from '../../componentes.js';
import { mapa } from '../../ilustracoes.js';
import { formatarData } from '../../../dominio/datas.js';
import { nomeDoTipo } from '../../../dominio/tipos.js';

const conclusao = (s) => html`
<form class="formulario" data-acao="concluir"><input type="hidden" name="id" value="${s.id}">
<label class="arquivo"><span>Tirar foto do serviço pronto</span><input type="file" name="foto" accept="image/*" capture="environment" required></label>
<label class="marcar-linha"><input type="checkbox" name="simular" value="sim">Demonstração: usar o local do chamado no lugar do GPS</label>
<button type="submit" class="acao">Concluir serviço</button></form>
<details><summary>Não foi possível fazer</summary>
${formulario('desistir', { id: s.id }, campo('Motivo', 'motivo', { obrigatorio: true }), 'Devolver para análise')}</details>`;

export const parada = (s, posicao, total) => html`
<section class="bloco parada"><small>Parada ${posicao} de ${total} · ${formatarData(s.agendadaPara)}</small>
<h2>${nomeDoTipo(s.tipo)}</h2><p>${s.rua} · ${s.bairro}</p><p>${selo(s.situacao)}</p>${mapa([s])}
${s.situacao === 'agendada' ? botao('Iniciar serviço', 'iniciar', { id: s.id }, 'primario') : conclusao(s)}</section>`;

export const semParada = () => html`
<section class="bloco parada"><h2>Tudo em dia</h2><p>Nenhum serviço agendado para esta equipe.</p></section>`;
