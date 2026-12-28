/** Resumo do dia (por bairro) e revisão das fotos, com correção no mapa. */
import { TIPOS, digitos, el, formatarCep, plural } from '/js/util.js';
import { avisar, botao, folha, icone, ir, voltar } from '/js/ui.js';
import { apagarOcorrencia, apagarSessao, listarSessoes, listarTodasOcorrencias, salvarOcorrencia } from '/js/banco.js';
import { acentuar, buscarEndereco } from '/js/enderecos.js';
import { SEM_BAIRRO, agrupar, bairroDe, diaDe, textoDia } from '/js/ocorrencias.js';
import { criarMapa } from '/js/mapa.js';
import { borrarArea } from '/js/borrar.js';
import { pedido } from '/js/telas/documento.js';

const doDia = async (dia) => (await listarTodasOcorrencias()).filter((o) => diaDe(o.t) === dia);
const comLocal = (o) => o.lat !== null;

export async function resumo(raiz, dia) {
  const lista = await doDia(dia);
  if (!lista.length) { ir('#/'); return undefined; }
  const grupos = agrupar(lista, bairroDe);
  const ids = new Set(lista.map((o) => o.sessao));
  const sessoes = (await listarSessoes()).filter((s) => ids.has(s.id));
  const escolhidos = new Set([...grupos].filter(([, itens]) => itens.some((o) => o.incluir)).map(([b]) => b));

  const gerar = botao('', {
    onclick: () => {
      const selecao = [...grupos].filter(([b]) => escolhidos.has(b))
        .map(([bairro, itens]) => ({ bairro, itens: itens.filter((o) => o.incluir) }))
        .filter((g) => g.itens.length);
      pedido.definir(selecao, `#/resumo/${dia}`);
      ir('#/dados');
    },
  });
  // um documento a cada 10 fotos, por bairro
  const atualizar = () => {
    const n = [...escolhidos].reduce((s, b) => s + Math.ceil(grupos.get(b).filter((o) => o.incluir).length / 10), 0);
    gerar.textContent = n ? `Gerar ${plural(n, 'documento', 'documentos')}` : 'Escolha um bairro';
    gerar.disabled = !n;
  };

  const cartoes = [...grupos].map(([bairro, itens]) => {
    const ruas = new Set(itens.map((o) => o.endereco?.rua || '')).size;
    const marcados = itens.filter((o) => o.incluir).length;
    return el('div', { class: 'cartao bairro' },
      el('label', { class: 'caixa' }, el('input', {
        type: 'checkbox', checked: escolhidos.has(bairro), disabled: !marcados, 'aria-label': `Incluir ${bairro}`,
        onchange: (e) => { if (e.target.checked) escolhidos.add(bairro); else escolhidos.delete(bairro); atualizar(); },
      })),
      el('a', { href: `#/revisao/${dia}/${encodeURIComponent(bairro)}` },
        el('span', { class: 'duas' }, el('b', {}, bairro),
          el('span', {}, `${plural(itens.length, 'problema', 'problemas')} em ${plural(ruas, 'rua', 'ruas')}`)),
        icone('seguir', 20)));
  });

  const mapa = el('div', { class: 'mapa', role: 'img', 'aria-label': 'Mapa com o percurso e os problemas marcados' });
  raiz.append(voltar('#/', 'flutua'), mapa,
    el('div', { class: 'corpo folha-conteudo' },
      el('h1', { class: 'titulo' }, `${plural(lista.length, 'problema', 'problemas')} em ${plural(grupos.size, 'bairro', 'bairros')}`),
      el('p', { class: 'suave' }, `${textoDia(dia)}. Cada bairro vira um documento. Toque para conferir as fotos.`),
      cartoes,
      el('div', { class: 'fim' }, gerar,
        botao('Apagar os registros deste dia', {
          onclick: async () => {
            if (!confirm(`Apagar as ${plural(lista.length, 'foto', 'fotos')} de ${textoDia(dia)}? Não dá para desfazer.`)) return;
            for (const o of lista) await apagarOcorrencia(o.id);
            for (const s of sessoes) {
              const resta = (await listarTodasOcorrencias()).some((o) => o.sessao === s.id);
              if (!resta) await apagarSessao(s.id);
            }
            ir('#/');
          },
        }, 'perigo'))));
  atualizar();
  return criarMapa(mapa, { percursos: sessoes.map((s) => s.percurso), pontos: lista.filter(comLocal) });
}

export async function revisao(raiz, dia, bairro) {
  // a lista desta tela fica fixa, mesmo que um arraste leve o ponto para outro bairro
  let lista = (await doDia(dia)).filter((o) => bairroDe(o) === bairro);
  if (!lista.length) { ir(`#/resumo/${dia}`); return undefined; }
  const ids = new Set(lista.map((o) => o.sessao));
  const percursos = (await listarSessoes()).filter((s) => ids.has(s.id)).map((s) => s.percurso);
  let miniaturas = [], desfazerMapa = () => {};

  const titulo = el('h1', { class: 'titulo' });
  const subtitulo = el('p', { class: 'suave' });
  const cartoes = el('div', { style: 'display:flex;flex-direction:column;gap:12px' });
  const gerar = botao('', {
    onclick: () => {
      const itens = lista.filter((o) => o.incluir);
      pedido.definir([...agrupar(itens, bairroDe)].map(([b, i]) => ({ bairro: b, itens: i })), location.hash);
      ir('#/dados');
    },
  });
  const atualizarBotao = () => {
    const n = lista.filter((o) => o.incluir).length;
    gerar.textContent = !n ? 'Marque um problema' : n > 10
      ? `Gerar ${Math.ceil(n / 10)} documentos com ${n} fotos`
      : `Gerar documento com ${plural(n, 'foto', 'fotos')}`;
    gerar.disabled = !n;
  };

  const numeroRua = (o) => o.endereco?.numero ? `Próximo ao nº ${o.endereco.numero}` : 'Sem número';

  function desenhar() {
    miniaturas.forEach(URL.revokeObjectURL);
    miniaturas = lista.map((o) => URL.createObjectURL(o.foto));
    const ruas = new Set(lista.map((o) => o.endereco?.rua || ''));
    const primeiro = lista[0]?.endereco;
    titulo.textContent = ruas.size === 1 && primeiro?.rua ? primeiro.rua : bairro;
    subtitulo.textContent = ruas.size === 1 && primeiro?.rua
      ? `${primeiro.bairro || SEM_BAIRRO}, CEP ${formatarCep(primeiro.cep)}. Desmarque o que não for problema.`
      : 'Desmarque o que não for problema.';
    cartoes.replaceChildren(...lista.map((o, i) => el('div', { class: 'cartao ocorrencia' },
      el('img', { src: miniaturas[i], alt: `Foto de ${TIPOS[o.tipo].nome}` }),
      el('div', { class: 'meio' },
        el('h2', {}, `${i + 1}. ${TIPOS[o.tipo].nome}`),
        el('p', {}, ruas.size > 1 && o.endereco ? `${o.endereco.rua}, ${numeroRua(o).toLowerCase()}` : o.endereco ? numeroRua(o) : 'Sem endereço: toque em Corrigir'),
        TIPOS[o.tipo].experimental && o.origem === 'ia'
          ? el('p', { class: 'pequeno suave' }, 'Detecção experimental. Se não for problema, desmarque.') : null,
        el('button', { type: 'button', class: 'ligacao', 'aria-label': `Corrigir ${TIPOS[o.tipo].nome}`, onclick: () => corrigir(o) }, 'Corrigir'),
        el('button', {
          type: 'button', class: 'ligacao', style: 'margin-left:8px', 'aria-label': `Borrar área da foto de ${TIPOS[o.tipo].nome}`,
          onclick: async () => {
            const nova = await borrarArea(o.foto);
            if (!nova) return;
            o.foto = nova;
            await salvarOcorrencia(o);
            desenhar();
          },
        }, 'Borrar área')),
      el('label', { class: 'caixa' }, el('input', {
        type: 'checkbox', checked: o.incluir, 'aria-label': `Incluir ${TIPOS[o.tipo].nome} no documento`,
        onchange: async (e) => { o.incluir = e.target.checked; atualizarBotao(); await salvarOcorrencia(o); },
      })))));
    atualizarBotao();
  }

  const mapa = el('div', { class: 'mapa', role: 'img', 'aria-label': 'Mapa dos problemas. Arraste um ponto para corrigir o lugar.' });
  function desenharMapa() {
    desfazerMapa();
    mapa.replaceChildren();
    desfazerMapa = criarMapa(mapa, {
      percursos,
      pontos: lista.map((o, i) => ({ o, i })).filter(({ o }) => comLocal(o)).map(({ o, i }) => ({
        lat: o.lat, lon: o.lon, rotulo: i + 1, nome: TIPOS[o.tipo].nome, aoArrastar: (lat, lon) => mover(o, lat, lon),
      })),
    });
  }

  async function mover(o, lat, lon) {
    let e = await buscarEndereco(lat, lon).catch(() => null);
    if (e) e = await acentuar(e);
    Object.assign(o, { lat, lon, endereco: e || o.endereco });
    await salvarOcorrencia(o);
    desenhar();
    avisar(e ? `Agora em ${e.rua}` : 'Sem endereço nesse ponto. Use Corrigir.');
  }

  function corrigir(o) {
    const e = o.endereco || {};
    const campo = (id, rotuloTexto, valor, extra = {}) => el('div', { class: 'campo' },
      el('label', { for: `c-${id}` }, rotuloTexto), el('input', { id: `c-${id}`, name: id, value: valor || '', autocomplete: 'off', ...extra }));
    const tipo = el('select', { id: 'c-tipo', name: 'tipo' },
      Object.entries(TIPOS).map(([k, v]) => el('option', { value: k }, v.nome)));
    tipo.value = o.tipo;

    const form = el('form', {},
      el('h2', {}, 'Corrigir'),
      el('div', { class: 'campo' }, el('label', { for: 'c-tipo' }, 'Tipo de problema'), tipo),
      campo('rua', 'Rua', e.rua, { maxLength: 120 }),
      el('div', { class: 'dois' },
        campo('numero', 'Número próximo', e.numero, { inputMode: 'numeric', maxLength: 6 }),
        campo('cep', 'CEP', formatarCep(e.cep), { inputMode: 'numeric', maxLength: 9 })),
      campo('bairro', 'Bairro', e.bairro, { maxLength: 100 }),
      campo('obs', 'Observação (opcional)', o.obs, { maxLength: 120 }),
      comLocal(o) ? el('a', { class: 'botao texto', target: '_blank', rel: 'noopener', href: `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lon}` }, 'Ver no Google Maps') : null,
      el('button', { class: 'botao', type: 'submit' }, 'Salvar'),
      botao('Apagar este registro', {
        onclick: async () => {
          if (!confirm('Apagar este registro e a foto?')) return;
          await apagarOcorrencia(o.id);
          lista = lista.filter((x) => x !== o);
          d.close();
          if (!lista.length) { ir(`#/resumo/${dia}`); return; }
          desenhar(); desenharMapa();
        },
      }, 'perigo'));
    const d = folha(form);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(form));
      o.tipo = v.tipo;
      o.obs = v.obs.trim();
      const endereco = { rua: v.rua.trim(), numero: digitos(v.numero), bairro: v.bairro.trim(), cep: digitos(v.cep), cidade: e.cidade || 'João Pessoa', uf: e.uf || 'PB' };
      o.endereco = endereco.rua || endereco.bairro ? endereco : null;
      await salvarOcorrencia(o);
      d.close();
      desenhar(); desenharMapa();
    });
  }

  raiz.append(voltar(`#/resumo/${dia}`, 'flutua'), mapa,
    el('div', { class: 'corpo folha-conteudo' }, titulo, subtitulo, cartoes, el('div', { class: 'fim' }, gerar)));
  desenhar();
  desenharMapa();
  return () => { desfazerMapa(); miniaturas.forEach(URL.revokeObjectURL); };
}
