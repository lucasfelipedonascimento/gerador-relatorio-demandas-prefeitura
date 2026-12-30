import { html } from '../../html.js';
import { botao, cabecalho, selo } from '../../componentes.js';
import { formatarData } from '../../../dominio/datas.js';
import { BAIRROS, nomeDoTipo } from '../../../dominio/tipos.js';
import { mapaDoBairro } from './desenho-mapa.js';
import { GRUPOS, enderecoDoMapa, grupoDe } from './grupos.js';

const ficha = (bairro, filtro, escolhida) => (s, indice) => html`
<li class="item grupo-${grupoDe(s)} ${s === escolhida ? 'escolhido' : ''}">
<a href="${enderecoDoMapa(bairro, filtro, s.id)}"><span class="numeral">${indice + 1}</span><span>
<strong>${nomeDoTipo(s.tipo)}</strong><small>${s.rua}</small></span></a>
<div class="rodape">${selo(s.situacao)}<small>${s.registros} pessoa(s)${s.agendadaPara && grupoDe(s) === 'agendadas' ? ` · ${formatarData(s.agendadaPara)}` : ''}</small>
${s.situacao === 'concluida' ? '' : botao('Eu também vejo isso', 'apoiar', { id: s.id })}</div></li>`;

const filtros = (bairro, filtro, doBairro) => {
  const opcoes = [['todas', 'Todas', doBairro.length],
    ...Object.entries(GRUPOS).map(([id, g]) => [id, g.nome, doBairro.filter((s) => grupoDe(s) === id).length])];
  return html`<nav class="filtros" aria-label="Situação">${opcoes.map(([id, nome, total]) => html`
<a class="filtro grupo-${id} ${id === filtro ? 'atual' : ''}" href="${enderecoDoMapa(bairro, id)}"><b>${total}</b>${nome}</a>`)}</nav>`;
};

export default (dados) => {
  const { bairro, filtro, doBairro, visiveis, destacadas, escolhida } = dados;
  return html`
${cabecalho(`Perto de você: ${bairro}`, 'Veja o que já foi registrado antes de pedir de novo. O mapa não mostra quem registrou.')}
<nav class="bairros" aria-label="Bairro">${BAIRROS.map((b) => html`<a class="${b === bairro ? 'atual' : ''}" href="${enderecoDoMapa(b, filtro)}">${b}</a>`)}</nav>
${filtros(bairro, filtro, doBairro)}
<div class="publico"><section class="quadro-mapa">${mapaDoBairro(dados)}<small>Mapa ilustrativo. Toque num número para ver o problema na lista.</small></section>
<section><h2>${visiveis.length > destacadas.length ? `${destacadas.length} mais urgentes de ${visiveis.length}` : `${visiveis.length} no bairro`}</h2>
<ol class="itens">${destacadas.map(ficha(bairro, filtro, escolhida))}</ol></section></div>`;
};
