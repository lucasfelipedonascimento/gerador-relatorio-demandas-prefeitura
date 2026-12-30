/** Tela do app da equipe, no mesmo desenho do app do cidadão. */
import { html } from '../../html.js';
import { escolha } from '../../componentes.js';
import { icones, linha, logo } from '../../celular.js';
import { formatarData } from '../../../dominio/datas.js';
import { nomeDoTipo } from '../../../dominio/tipos.js';
import { parada, semParada } from './parada.js';

const outrasParadas = (equipeId, outras) => html`
<h2 class="secao">Outras paradas</h2><ul class="bloco linhas">${outras.slice(0, 8).map((s) => linha(
    `#/equipe/${equipeId}/${s.id}`, icones.pino, `${nomeDoTipo(s.tipo)} · ${s.rua}`, `${s.bairro} · ${formatarData(s.agendadaPara)}`))}</ul>`;

export default ({ equipes, equipeId, paradas, paradaEscolhida }) => {
  const atual = paradas.find((s) => s.id === paradaEscolhida) ?? paradas[0];
  const outras = paradas.filter((s) => s !== atual);
  const equipe = equipes.find((e) => e.id === equipeId);
  return html`<div class="app-celular">
<div class="heroi curto"><div class="logotipo">${logo}Rua em Dia · Equipe</div>
<h1>${equipe?.nome ?? 'Equipe'}</h1><p>${paradas.length} serviço(s) na fila</p></div>
<div class="corpo sobrepoe">
<div class="bloco troca">${escolha('Trocar de equipe', 'equipe', equipes.map((e) => [e.id, e.nome]), equipeId)}</div>
${atual ? parada(atual, paradas.indexOf(atual) + 1, paradas.length) : semParada()}
${outras.length ? outrasParadas(equipeId, outras) : ''}</div></div>`;
};
