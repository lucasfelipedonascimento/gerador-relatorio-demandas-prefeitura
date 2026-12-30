/** Liga tudo: repositórios, serviços, rotas e eventos. */
import { criarRepositorios } from './dados/repositorios.js';
import { criarContexto } from './servicos/index.js';
import { TELAS, lerEndereco } from './ui/rotas.js';
import { menu } from './ui/menu.js';
import { html } from './ui/html.js';
import { baixarCsv, lerFormulario } from './ui/navegador.js';

const contexto = criarContexto(criarRepositorios());
const filtros = {};
const raiz = document.getElementById('app');
const aviso = document.getElementById('aviso');
let relogio = 0;

function avisar(texto) {
  aviso.textContent = texto;
  clearTimeout(relogio);
  relogio = setTimeout(() => { aviso.textContent = ''; }, 4000);
}

async function contagensDoMenu() {
  const recebidas = await contexto.triagem.caixaDeEntrada();
  const { retornos } = await contexto.garantia.painel();
  return { triagem: recebidas.length, garantia: retornos.length };
}

let pedido = 0;
async function desenhar() {
  const meu = ++pedido;
  const { nome, partes } = lerEndereco(location.hash);
  let corpo;
  try {
    const tela = TELAS[nome];
    corpo = tela.desenhar(await tela.carregar(contexto, partes, filtros));
  } catch (erro) {
    console.error(erro);
    corpo = html`<p class="destaque">${erro.message} <a href="#/visao">Voltar ao início</a></p>`;
  }
  const pagina = html`${menu(nome, await contagensDoMenu())}<main>${corpo}</main>`;
  if (meu === pedido) raiz.innerHTML = pagina.toString();
}

async function executar(acao, campos) {
  const tela = TELAS[lerEndereco(location.hash).nome];
  try {
    const resultado = await tela.acoes[acao](contexto, campos);
    if (resultado.aviso) avisar(resultado.aviso);
    if (resultado.arquivo) baixarCsv(resultado.arquivo);
    if (resultado.ir && resultado.ir !== location.hash) location.hash = resultado.ir;
    else await desenhar();
  } catch (erro) {
    avisar(erro.message);
  }
}

raiz.addEventListener('click', (evento) => {
  const botao = evento.target.closest('button[data-acao]');
  if (botao) executar(botao.dataset.acao, { ...botao.dataset });
});

raiz.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const formulario = evento.target;
  executar(formulario.dataset.acao, await lerFormulario(formulario, contexto.repositorios));
});

// Listas fora de formulário são filtros da tela.
raiz.addEventListener('change', (evento) => {
  const { name, value, form, files } = evento.target;
  // O campo de arquivo fica escondido: o rótulo mostra o que foi escolhido.
  const rotulo = evento.target.closest('.arquivo')?.querySelector('span');
  if (rotulo && files?.[0]) rotulo.textContent = files[0].name;
  if (form || evento.target.tagName !== 'SELECT') return;
  if (name === 'equipe') { location.hash = `#/equipe/${value}`; return; }
  filtros[name] = value;
  desenhar();
});

window.addEventListener('hashchange', () => { window.scrollTo(0, 0); desenhar(); });
desenhar();
