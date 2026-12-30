/** "Antes de sair" e a tela de mapeamento. A câmera e a IA são simuladas. */
import { html } from '../../html.js';
import { nomeDoTipo } from '../../../dominio/tipos.js';
import { icones, topo } from '../../celular.js';
import { ACHADOS } from './locais.js';

const DICAS = [
  ['suporte', 'Prenda o celular no suporte, com a câmera de trás livre.'],
  ['pino', 'Permita a câmera e a localização. É assim que o app descobre rua, bairro e CEP.'],
  ['raio', 'Ligue o carregador.'],
  ['olho', 'Deixe o app na tela: se sair dele, a câmera para.'],
  ['mudo', 'O app usa só a câmera de trás e não grava som.'],
];

export const preparar = () => html`
${topo('#/cidadao', 'Mapear')}
<div class="corpo"><h1 class="titulo">Antes de sair</h1>
<ul class="dicas">${DICAS.map(([icone, texto]) => html`<li>${icones[icone]}<span>${texto}</span></li>`)}</ul>
<div class="fim"><p class="centro"><strong>Inicie com o carro parado. Dirigindo, não mexa no celular.</strong></p>
<a class="acao" href="#/cidadao/mapear">Iniciar mapeamento</a></div></div>`;

export const mapear = () => html`
<div class="camera">
<div class="placa"><div><h1>${ACHADOS[0].bairro}</h1><p>${ACHADOS[0].rua}</p></div></div>
<div class="visor"><img src="icones/rua.svg" alt="Câmera simulada olhando a rua"><span class="etiqueta">${nomeDoTipo(ACHADOS[0].tipo)}</span></div>
<div class="gaveta"><p class="contagem"><b>${ACHADOS.length}</b><span>problemas registrados<br>nesta saída (simulação)</span></p>
<a class="acao" href="#/cidadao/revisao">Parar e revisar</a>
<a class="acao texto" href="#/cidadao">Descartar</a></div></div>`;
