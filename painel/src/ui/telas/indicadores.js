import { html } from '../html.js';
import { barra, cabecalho, cartao, numero } from '../componentes.js';

export default {
  carregar: (ctx) => ctx.indicadores.desempenho(),

  desenhar: ({ concluidas, confirmadas, diasAteConcluir, porTipo }) => {
    const maior = Math.max(1, ...porTipo.map(([, dias]) => dias));
    return html`
${cabecalho('Indicadores', 'Calculados sobre os dados de exemplo')}
<div class="numeros">${numero(concluidas, 'Concluídas')}${numero(`${diasAteConcluir} dias`, 'Até concluir', 'média')}
${numero(confirmadas, 'Confirmadas pelo cidadão', 'serviço feito de fato')}</div>
${cartao('Dias até concluir, por tipo', porTipo.map(([tipo, dias]) => barra(tipo, dias, maior)))}`;
  },
};
