/** Troca de telas (pelo endereço depois do #) e instalação do app. */
import { $, el } from '/js/util.js';
import { botao } from '/js/ui.js';
import { inicio, instalar, preparar } from '/js/telas/inicio.js';
import { captura } from '/js/telas/captura.js';
import { resumo, revisao } from '/js/telas/revisao.js';
import { dados, pronto } from '/js/telas/documento.js';
import { solicitacao, solicitacoes } from '/js/telas/solicitacoes.js';

const ROTAS = [
  [/^$/, inicio],
  [/^instalar$/, instalar],
  [/^preparar$/, preparar],
  [/^mapear$/, captura],
  [/^resumo\/([\d-]+)$/, resumo],
  [/^revisao\/([\d-]+)\/(.+)$/, revisao],
  [/^dados(\/manual)?$/, dados],
  [/^pronto$/, pronto],
  [/^solicitacoes$/, solicitacoes],
  [/^solicitacao\/([\d-]+)$/, solicitacao],
];

let sair = null, vez = 0;

async function mostrar() {
  const caminho = location.hash.replace(/^#\/?/, '');
  const [rota, tela] = ROTAS.find(([r]) => r.test(caminho)) || ROTAS[0];
  const minha = ++vez;
  const raiz = el('main', { class: 'tela' });
  try { sair?.(); } catch (e) { console.warn(e); }
  sair = null;
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  try {
    const partes = (caminho.match(rota) || []).slice(1).map((p) => p && decodeURIComponent(p));
    const limpar = await tela(raiz, ...partes);
    if (minha !== vez) { limpar?.(); return; }
    sair = limpar || null;
  } catch (e) {
    console.error(e);
    if (minha !== vez) return;
    raiz.replaceChildren(el('div', { class: 'corpo' },
      el('p', { class: 'alerta' }, 'Algo deu errado ao abrir esta tela. Recarregue a página.'),
      botao('Recarregar', { onclick: () => location.reload() })));
  }
  $('app').replaceChildren(raiz);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', mostrar);
mostrar();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('sem modo offline:', e));
}
