import { html } from './html.js';

export const MENU = [
  ['visao', 'Visão geral'], ['triagem', 'Triagem'], ['andamento', 'Andamento'], ['agenda', 'Agenda das equipes'],
  ['licitacoes', 'Licitações e contratos'], ['garantia', 'Garantia das obras'], ['empresas', 'Empresas'],
  ['nao-feitas', 'Não serão feitas'], ['indicadores', 'Indicadores'],
];
const CELULAR = [['cidadao', 'App do cidadão'], ['equipe', 'App da equipe'], ['mapa', 'Mapa público']];

const item = (atual, contagens) => ([rota, nome]) => html`
<a href="#/${rota}" class="${rota === atual ? 'atual' : ''}">${nome}${contagens[rota] ? html`<b>${contagens[rota]}</b>` : ''}</a>`;

export const menu = (atual, contagens) => html`
<nav class="menu"><div class="marca"><svg width="36" height="36" viewBox="8 8 80 80" aria-hidden="true"><path d="M14.5 53.2 27.2 40.5 41 54.3 70.6 18.6 82.4 27.8 48.6 77.4Q42.6 84.6 35.6 77.4z" fill="#fff"/><path d="M45 66 74.5 26.5" fill="none" stroke="#0b2f9e" stroke-width="2.6" stroke-dasharray="7 5.5"/><circle cx="42" cy="25" r="10.5" fill="#ffb81c"/></svg><div>Rua em Dia<small>Gestão municipal</small></div></div>
${MENU.map(item(atual, contagens))}
<hr>${CELULAR.map(item(atual, contagens))}
<p class="aviso-demo">Protótipo. Dados de exemplo, em memória: recarregar a página recomeça.</p></nav>`;
