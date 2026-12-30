import { html } from '../../html.js';
import { estaAberta } from '../../../dominio/situacoes.js';
import { icones, linha, logo } from '../../celular.js';

export default ({ minhas }) => html`
<div class="heroi"><div class="logotipo">${logo}Rua em Dia</div>
<h1>Mostre à prefeitura o que a sua rua precisa</h1>
<p>O celular olha a rua, encontra os problemas e envia à prefeitura.</p>
<img src="icones/rua.svg" width="390" height="284" alt="Rua ao nascer do sol, com casas, coqueiros e um buraco destacado"></div>
<div class="corpo sobrepoe">
<a class="acao sol" href="#/cidadao/preparar">${icones.camera}Começar a mapear</a>
<ul class="bloco linhas">
${linha('#/cidadao/solicitacoes', icones.documento, 'Minhas solicitações', `${minhas.length} enviada(s) · ${minhas.filter(estaAberta).length} em andamento`)}
${linha('#/cidadao/nova', icones.documento, 'Preencher sem mapear', 'Use fotos que você já tem')}
</ul>
<p class="pequeno centro fim">Protótipo: nada sai deste navegador.</p></div>`;
