/** "Minhas solicitações" e o acompanhamento de cada uma. */
import { html } from '../../html.js';
import { botao, selo } from '../../componentes.js';
import { SITUACOES } from '../../../dominio/situacoes.js';
import { formatarData } from '../../../dominio/datas.js';
import { nomeDoTipo } from '../../../dominio/tipos.js';
import { icones, linha, topo } from '../../celular.js';

export const listaDeSolicitacoes = ({ minhas }) => html`
${topo('#/cidadao', 'Minhas solicitações')}
<div class="corpo">${minhas.length ? html`<ul class="bloco linhas">${minhas.map((s) => linha(
    `#/cidadao/solicitacao/${s.id}`, icones.documento, `${nomeDoTipo(s.tipo)} · ${s.rua}`, `${s.id} · ${SITUACOES[s.situacao]}`))}</ul>`
    : html`<p class="suave centro">Você ainda não enviou nenhuma solicitação.</p>`}</div>`;

const avisoDaSituacao = (s) => {
  if (s.situacao === 'agendada') return html`<p class="nota">Agendada para ${formatarData(s.agendadaPara)}.</p>`;
  if (s.situacao === 'naoSeraFeita') return html`<p class="nota">Não é da Prefeitura: encaminhada a ${s.destino}. ${s.motivoRecusa}</p>`;
  return '';
};

const conferencia = (s) => {
  if (s.confirmada) return html`<p class="nota">Você confirmou o serviço.</p>`;
  if (s.situacao !== 'concluida') return '';
  return html`<div class="fim">${botao('Foi feito', 'confirmar', { id: s.id }, 'primario')}${botao('Continua o problema', 'reabrir', { id: s.id }, 'perigo')}</div>`;
};

export const acompanhamento = ({ s }) => html`
${topo('#/cidadao/solicitacoes', 'Solicitação')}
<div class="corpo"><h1 class="titulo">${s.rua}</h1>
<p class="suave">${s.id} · ${nomeDoTipo(s.tipo)} · ${s.registros} pessoa(s)</p>
<p>${selo(s.situacao)}</p>${avisoDaSituacao(s)}
${s.evidencia ? html`<img class="foto" src="${s.evidencia.foto}" alt="Foto do serviço pronto">` : ''}
<ol class="bloco etapas">${s.historico.map((h) => html`<li><b>${h.texto}</b><span>${formatarData(h.data)}</span></li>`)}</ol>
${conferencia(s)}</div>`;
