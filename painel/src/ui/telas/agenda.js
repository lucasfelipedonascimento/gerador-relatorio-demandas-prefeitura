import { html } from '../html.js';
import { botao, cabecalho, cartao, link } from '../componentes.js';
import { diaDaSemana, formatarDiaMes, segundaFeiraDe, somarDias } from '../../dominio/datas.js';
import { PREVISAO_DE_CHUVA } from '../../servicos/agenda.js';
import { nomeDoTipo } from '../../dominio/tipos.js';

function bairrosDe(servicos) {
  const [primeiro, ...outros] = new Set(servicos.map((s) => s.bairro));
  return outros.length ? `${primeiro} +${outros.length}` : primeiro;
}

const celula = (servicos, data) => html`<td class="${PREVISAO_DE_CHUVA.includes(data) && servicos.length ? 'alerta' : ''}">
${servicos.length ? html`<a href="#/detalhe/${servicos[0].id}"><strong>${bairrosDe(servicos)}</strong></a><small>${servicos.length} ponto(s)</small>` : ''}
${PREVISAO_DE_CHUVA.includes(data) && servicos.length ? html`<small>Rever: chuva</small>` : ''}</td>`;

export default {
  async carregar(ctx, [segundaPedida]) {
    const segunda = segundaPedida ?? segundaFeiraDe(ctx.hoje());
    const viagem = (await ctx.agenda.aproveitarViagem('asf2', ctx.hoje())).slice(0, 3);
    return { ...(await ctx.agenda.semana(segunda)), segunda, viagem, hoje: ctx.hoje() };
  },

  desenhar: ({ dias, linhas, segunda, viagem, hoje }) => html`
${cabecalho('Agenda das equipes', `Semana de ${formatarDiaMes(dias[0])} a ${formatarDiaMes(dias[4])}`,
    html`${link('Semana anterior', `#/agenda/${somarDias(segunda, -7)}`)}${link('Próxima semana', `#/agenda/${somarDias(segunda, 7)}`)}`)}
${cartao('', html`<div class="rolagem"><table class="agenda"><thead><tr><th>Equipe</th>${dias.map((d) =>
    html`<th>${diaDaSemana(d)} ${formatarDiaMes(d)}</th>`)}</tr></thead>
<tbody>${linhas.map(({ equipe, dias: porDia }) => html`<tr><th>${equipe.nome}<small>${equipe.secretaria}</small></th>${porDia.map((s, i) => celula(s, dias[i]))}</tr>`)}</tbody></table></div>`)}
${viagem.length ? cartao('Aproveite a viagem', html`<p>Há pontos sem data a menos de 400 m da rota de hoje da equipe Asfalto 2.</p>
${viagem.map((s) => html`<p class="linha"><span>${nomeDoTipo(s.tipo)} · ${s.rua}</span>${botao('Incluir na rota', 'incluir', { id: s.id, data: hoje })}</p>`)}`) : ''}`,

  acoes: {
    async incluir(ctx, { id, data }) {
      await ctx.agenda.agendar(id, { equipeId: 'asf2', data });
      return { aviso: 'Ponto incluído na rota.' };
    },
  },
};
