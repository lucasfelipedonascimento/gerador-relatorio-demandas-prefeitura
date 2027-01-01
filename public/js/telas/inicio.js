/** Início, instalação e preparação para sair. */
import { el, plural } from '/js/util.js';
import { botao, icone, ir, logo, svg, topo, voltar } from '/js/ui.js';
import { listarTodasOcorrencias } from '/js/banco.js';
import { listarSolicitacoes } from '/js/historico.js';
import { agrupar, bairroDe, diaDe, textoDia } from '/js/ocorrencias.js';
import { carregarIA } from '/js/ia.js';
import { carregarEnderecos } from '/js/enderecos.js';
import { controlado } from '/js/offline.js';
import { aoMudar, instalado, instalarAgora, podeInstalar } from '/js/instalacao.js';

const linha = (href, ic, titulo, sub) => el('li', {}, el('a', { href },
  el('span', { class: 'selo' }, icone(ic, 23)),
  el('span', { class: 'duas' }, el('b', {}, titulo), el('span', {}, sub)),
  icone('seguir', 20)));

export async function inicio(raiz) {
  const dias = agrupar(await listarTodasOcorrencias().catch(() => []), (o) => diaDe(o.t));
  const hoje = diaDe(Date.now());
  const feitas = listarSolicitacoes();
  const linhasDias = [...dias.keys()].sort().reverse().map((dia) => {
    const lista = dias.get(dia);
    return linha(`#/resumo/${dia}`, 'pino', dia === hoje ? 'Mapeamento de hoje' : `Mapeamento de ${textoDia(dia)}`,
      `${plural(lista.length, 'problema', 'problemas')} em ${plural(agrupar(lista, bairroDe).size, 'bairro', 'bairros')}`);
  });

  raiz.append(
    el('div', { class: 'heroi' },
      el('div', { class: 'marca' }, logo(40), 'Rua em Dia'),
      el('h1', {}, 'Mostre à prefeitura o que a sua rua precisa'),
      el('p', {}, 'O celular olha a rua, encontra os problemas e monta o documento.'),
      el('img', { src: '/icones/rua.svg', width: 390, height: 284, alt: 'Rua ao nascer do sol, com casas, coqueiros e um buraco destacado', style: 'display:block;width:100%;height:auto' })),
    el('div', { class: 'corpo sobrepoe', style: 'padding-top:0' },
      botao([icone('camera', 25), 'Começar a mapear'], { href: '#/preparar' }, 'sol destaque'),
      el('ul', { class: 'cartao linhas' },
        linhasDias,
        feitas.length ? linha('#/solicitacoes', 'documento', 'Minhas solicitações',
          `${plural(feitas.length, 'gerada', 'geradas')} · ${feitas.filter((s) => !s.protocolo).length} sem protocolo`) : null,
        linha('#/dados/manual', 'documento', 'Preencher sem mapear', 'Use fotos que você já tem'),
        instalado() ? null : linha('#/instalar', 'celular', 'Instalar no celular', 'Abre direto da tela inicial')),
      el('p', { class: 'pequeno suave centro fim' }, 'As fotos e os mapeamentos ficam só neste celular.')));
}

export function instalar(raiz) {
  const passos = el('ol', { class: 'passos' });
  const acao = el('div', { class: 'fim' });
  const aba = (id, texto) => el('button', { type: 'button', onclick: () => mostrar(id) }, texto);
  const abas = { android: aba('android', 'Android'), ios: aba('ios', 'iPhone') };
  let atual = /iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : 'android';

  function mostrar(id = atual) {
    atual = id;
    for (const [k, b] of Object.entries(abas)) b.setAttribute('aria-pressed', String(k === id));
    const itens = id === 'ios'
      ? [['No Safari, toque em ', 'Compartilhar', '.'], ['Escolha ', 'Adicionar à Tela de Início', '.'], ['Toque em ', 'Adicionar', '.']]
      : podeInstalar()
        ? [['Toque em ', 'Instalar', ' aqui embaixo.'], ['Confirme no aviso do navegador.'], ['Abra pelo ícone, como qualquer app.']]
        : [['No Chrome, abra o menu ', '⋮', '.'], ['Toque em ', 'Instalar app', ' ou Adicionar à tela inicial.'], ['Abra pelo ícone, como qualquer app.']];
    passos.replaceChildren(...itens.map(([a, b, c]) => el('li', {}, el('span', {}, a, b ? el('strong', {}, b) : null, c || ''))));
    acao.replaceChildren(
      instalado() ? el('p', { class: 'nota centro' }, 'O Rua em Dia já está instalado neste aparelho.')
        : id === 'android' && podeInstalar()
          ? botao('Instalar', { onclick: async () => { if (await instalarAgora()) ir('#/'); } })
          : botao('Voltar ao início', { href: '#/' }, 'claro'));
  }

  raiz.append(
    el('div', { class: 'capa' },
      svg('<svg width="300" height="300" viewBox="0 0 300 300" aria-hidden="true"><circle cx="150" cy="150" r="150" fill="#ffb81c"/></svg>'),
      voltar('#/'),
      el('div', { class: 'icone-app' }, el('img', { src: '/icones/icone.svg', width: 120, height: 120, alt: '', style: 'display:block' }))),
    el('div', { class: 'corpo', style: 'padding-top:26px;gap:18px' },
      el('h1', { class: 'titulo' }, 'Deixe o Rua\u00a0em\u00a0Dia na tela inicial'),
      el('p', { class: 'suave' }, 'Abre em tela cheia e se atualiza sozinho. Depois da primeira carga, o mapeamento funciona até sem internet.'),
      el('div', { class: 'abas' }, abas.android, abas.ios),
      passos, acao));
  mostrar();
  return aoMudar(() => mostrar());
}

export function preparar(raiz) {
  const barra = el('progress', { id: 'carga', max: 100, value: 0 });
  const situacao = el('label', { for: 'carga', style: 'font-weight:600' }, 'Preparando o reconhecimento de imagens');
  const nota = el('p', { class: 'pequeno suave' }, 'Na primeira vez são cerca de 160 MB. Prefira o Wi-Fi.');
  const iniciar = botao('Preparando…', { disabled: true, onclick: () => ir('#/mapear') });
  let vivo = true;

  const dica = (ic, texto) => el('li', {}, icone(ic, 26), el('span', {}, texto));
  raiz.append(
    topo('#/', 'Mapear'),
    el('div', { class: 'corpo' },
      el('h1', { class: 'titulo' }, 'Antes de sair'),
      el('ul', { class: 'dicas' },
        dica('suporte', 'Prenda o celular no suporte, com a câmera de trás livre.'),
        dica('pino', 'Permita a câmera e a localização. É assim que o app descobre rua, bairro e CEP.'),
        dica('raio', 'Ligue o carregador.'),
        dica('olho', 'Deixe o app na tela: se sair dele, a câmera para.'),
        dica('mudo', 'O app usa só a câmera de trás e não grava som.')),
      el('div', { class: 'fim' },
        el('p', { class: 'centro', style: 'font-weight:600' }, 'Inicie com o carro parado. Dirigindo, não mexa no celular.'),
        situacao, barra, nota, iniciar)));

  // pede ao navegador para não apagar as fotos e os arquivos baixados
  navigator.storage?.persist?.().catch(() => {});
  // o mapa da revisão também precisa abrir sem internet
  controlado.then(() => ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']
    .forEach((f) => fetch(`/vendor/maplibre/${f}`).catch(() => {})));

  Promise.all([
    carregarIA((p) => {
      barra.value = Math.round(p * 95);
      if (p >= 1) situacao.textContent = 'Ligando o reconhecimento…';
    }),
    carregarEnderecos(),
  ]).then(() => {
    if (!vivo) return;
    barra.value = 100;
    situacao.textContent = 'Reconhecimento pronto';
    nota.textContent = 'Ele funciona no próprio celular: nenhuma imagem é enviada.';
    iniciar.textContent = 'Iniciar mapeamento';
    iniciar.disabled = false;
  }).catch((e) => {
    console.error(e);
    if (!vivo) return;
    barra.hidden = true;
    situacao.textContent = 'Não foi possível preparar o reconhecimento.';
    nota.textContent = 'Confira a internet e abra esta tela de novo. Ou siga marcando os problemas à mão.';
    iniciar.textContent = 'Mapear marcando à mão';
    iniciar.disabled = false;
  });
  return () => { vivo = false; };
}
