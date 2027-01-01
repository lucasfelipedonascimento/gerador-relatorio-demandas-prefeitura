/** Resumo do dia (por bairro) e revisão das fotos, com correção no mapa. */
import { TIPOS, data, digitos, el, formatarCep, nomeDe, plural } from '/js/util.js';
import { avisar, botao, folha, icone, ir, voltar } from '/js/ui.js';
import { apagarOcorrencia, apagarSessao, listarSessoes, listarTodasOcorrencias, salvarOcorrencia } from '/js/banco.js';
import { acentuar, buscarEndereco } from '/js/enderecos.js';
import { SEM_BAIRRO, agrupar, bairroDe, diaDe, marcarAnteriores, mesmoLado, resolver, textoDia, textoGravidade, juntar, tudo, unir } from '/js/ocorrencias.js';
import { criarMapa } from '/js/mapa.js';
import { borrarArea } from '/js/borrar.js';
import { exportarZip } from '/js/exportar.js';
import { ORGAOS, carregarRodovias, orgaoDe, rodoviaEm, sugerido } from '/js/orgaos.js';
import { porAparencia } from '/js/tinta.js';
import { pedido } from '/js/telas/documento.js';

const doDia = async (dia) => marcarAnteriores(unir(await listarTodasOcorrencias())).filter((o) => diaDe(o.t) === dia);
const jaMapeados = (itens) => {
  const n = itens.filter((o) => o.antes).length;
  return n ? ` · ${plural(n, 'já mapeado antes', 'já mapeados antes')}` : '';
};
const aConferir = (itens) => {
  const n = itens.filter((o) => o.pintura === 'conferir').length;
  return n ? ` · ${plural(n, 'lombada a conferir', 'lombadas a conferir')}` : '';
};
const comLocal = (o) => o.lat !== null;
const vaiNoDocumento = (o) => o.incluir && !o.resolvido;
/** Cada órgão recebe o seu documento. */
const textoGerar = (itens) => {
  const orgaos = new Set(itens.map(orgaoDe)).size, fotos = plural(itens.flatMap(tudo).length, 'foto', 'fotos');
  return orgaos > 1 ? `Gerar ${orgaos} documentos com ${fotos}` : `Gerar documento com ${fotos}`;
};
const seloOrgao = (id) => el('span', { class: `orgao ${id}` }, ORGAOS[id].selo);

/** A medição de tinta da faixa; some se a pessoa trocou o tipo. */
const medicaoDe = (o) => (o.tipo === 'faixa' && o.tinta) || null;
const PINTADOS = ['linha', 'ciclofaixa'];
/** O contorno do buraco, da rachadura ou da pintura gasta; some se a pessoa trocou para outro tipo. */
const contornoDe = (o) => (['buraco', 'rachadura', ...PINTADOS].includes(o.tipo) && !o.tinta && o.marca) || null;
const marcaDe = (o) => (medicaoDe(o) ? o.marca : contornoDe(o)) || null;
const porcento = (v) => `${Math.round(v * 100)}%`;
const sumiram = (m) => (m.faltam ? plural(m.faltam, 'listra sumiu', 'listras sumiram') : '');

/** A foto e a marcação da IA por cima: na faixa, a tinta com os números; no buraco e na rachadura, a área danificada. */
function fotoMedida(o, url, marca) {
  const foto = el('img', { src: url, alt: `Foto de ${nomeDe(o)}` });
  const m = medicaoDe(o);
  if (!m && !marca) return [foto];
  const numeros = m && el('div', { class: 'numeros' },
    el('div', {}, el('b', {}, porcento(m.media)), el('span', {}, 'de tinta, na média')),
    el('div', {}, el('b', {}, porcento(m.pior)), el('span', {}, 'na pior listra')));
  const notas = !m ? [
    el('p', { class: 'pequeno suave' }, 'Marcação feita pela IA: pode passar um pouco do estrago ou deixar um pedaço de fora.'),
  ] : [
    m.faltam ? el('p', { class: 'pequeno suave' }, `${sumiram(m)} por completo: em rosa, onde deveria haver tinta.`) : null,
    o.outras?.length ? el('p', { class: 'pequeno suave' }, 'Há mais de uma faixa gasta na foto: os números são da mais gasta.') : null,
    porAparencia(m) ? el('p', { class: 'pequeno suave' }, 'Entrou na lista pela aparência da pintura, que a IA também avalia.') : null,
  ];
  if (!marca) return [foto, numeros, ...notas];
  const camada = el('img', { src: marca, alt: '' });
  const legenda = !m ? el('div', { class: 'legenda' }, el('span', {}, el('i', { class: 'falta' }), PINTADOS.includes(o.tipo) ? 'Pintura gasta' : 'Área danificada')) : el('div', { class: 'legenda' },
    el('span', {}, el('i', { class: 'tem' }), 'Tem tinta'), el('span', {}, el('i', { class: 'falta' }), 'Falta tinta'),
    m.longe ? el('span', {}, el('i', { class: 'longe' }), 'Longe demais para medir') : null);
  const botoes = [[true, m ? 'Com medição' : 'Com marcação'], [false, 'Só a foto']].map(([com, texto]) => el('button', {
    type: 'button', 'aria-pressed': String(com),
    onclick: () => {
      camada.hidden = !com;
      legenda.style.visibility = com ? '' : 'hidden'; // sem tirar do lugar: a tela não pula
      botoes.forEach((b, i) => b.setAttribute('aria-pressed', String(!i === com)));
    },
  }, texto));
  return [el('div', { class: 'filtros', role: 'group', 'aria-label': 'O que mostrar na foto' }, botoes),
    el('div', { class: 'camadas' }, foto, camada), legenda, numeros, ...notas];
}

export async function resumo(raiz, dia) {
  await carregarRodovias();
  const lista = await doDia(dia);
  if (!lista.length) { ir('#/'); return undefined; }
  const grupos = agrupar(lista, bairroDe);
  const ids = new Set(lista.map((o) => o.sessao));
  const sessoes = (await listarSessoes()).filter((s) => ids.has(s.id));
  const escolhidos = new Set([...grupos].filter(([, itens]) => itens.some(vaiNoDocumento)).map(([b]) => b));

  const gerar = botao('', {
    onclick: () => {
      const selecao = [...grupos].filter(([b]) => escolhidos.has(b))
        .map(([bairro, itens]) => ({ bairro, itens: itens.filter(vaiNoDocumento) }))
        .filter((g) => g.itens.length);
      pedido.definir(selecao, `#/resumo/${dia}`);
      ir('#/dados');
    },
  });
  const atualizar = () => {
    const itens = [...escolhidos].flatMap((b) => grupos.get(b).filter(vaiNoDocumento));
    gerar.textContent = itens.length ? textoGerar(itens) : 'Escolha um bairro';
    gerar.disabled = !itens.length;
  };

  const cartoes = [...grupos].map(([bairro, itens]) => {
    const ruas = new Set(itens.map((o) => o.endereco?.rua || '')).size;
    const marcados = itens.filter(vaiNoDocumento).length;
    return el('div', { class: 'cartao bairro' },
      el('label', { class: 'caixa' }, el('input', {
        type: 'checkbox', checked: escolhidos.has(bairro), disabled: !marcados, 'aria-label': `Incluir ${bairro}`,
        onchange: (e) => { if (e.target.checked) escolhidos.add(bairro); else escolhidos.delete(bairro); atualizar(); },
      })),
      el('a', { href: `#/revisao/${dia}/${encodeURIComponent(bairro)}` },
        el('span', { class: 'duas' }, el('b', {}, bairro),
          el('span', {}, `${plural(itens.length, 'problema', 'problemas')} em ${plural(ruas, 'rua', 'ruas')}${jaMapeados(itens)}${aConferir(itens)}`)),
        icone('seguir', 20)));
  });

  const mapa = el('div', { class: 'mapa', role: 'img', 'aria-label': 'Mapa com o percurso e os problemas marcados' });
  raiz.append(voltar('#/', 'flutua'), mapa,
    el('div', { class: 'corpo folha-conteudo' },
      el('h1', { class: 'titulo' }, `${plural(lista.length, 'problema', 'problemas')} em ${plural(grupos.size, 'bairro', 'bairros')}`),
      el('p', { class: 'suave' }, `${textoDia(dia)}${jaMapeados(lista)}${aConferir(lista)}. Toque para conferir as fotos.`),
      cartoes,
      el('div', { class: 'fim' }, gerar,
        botao('Exportar fotos e correções', {
          onclick: async () => {
            try {
              // relê: a lista desta tela pode estar atrás das correções
              const url = URL.createObjectURL(await exportarZip(await doDia(dia)));
              el('a', { href: url, download: `rua-em-dia-fotos-${dia}.zip` }).click();
              setTimeout(() => URL.revokeObjectURL(url), 60000);
            } catch (e) {
              console.warn(e);
              avisar('Não foi possível exportar.');
            }
          },
        }, 'claro'),
        botao('Apagar os registros deste dia', {
          onclick: async () => {
            if (!confirm(`Apagar as ${plural(lista.flatMap(tudo).length, 'foto', 'fotos')} de ${textoDia(dia)}? Não dá para desfazer.`)) return;
            for (const o of lista.flatMap(tudo)) await apagarOcorrencia(o.id);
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
  await carregarRodovias();
  let filtro = null; // só mostra os problemas de um órgão
  // a lista desta tela fica fixa, mesmo que um arraste leve o ponto para outro bairro
  let todas = unir(await listarTodasOcorrencias());
  // ids escolhidos para virar um problema só, na ordem do toque; null fora desse modo
  let juntando = null;
  let lista = todas.filter((o) => diaDe(o.t) === dia && bairroDe(o) === bairro);
  if (!lista.length) { ir(`#/resumo/${dia}`); return undefined; }
  const ids = new Set(lista.map((o) => o.sessao));
  const percursos = (await listarSessoes()).filter((s) => ids.has(s.id)).map((s) => s.percurso);
  let miniaturas = [], desfazerMapa = () => {};

  const titulo = el('h1', { class: 'titulo' });
  const filtros = el('div', { class: 'filtros', role: 'group', 'aria-label': 'Mostrar por órgão', hidden: true });
  const subtitulo = el('p', { class: 'suave' });
  const cartoes = el('div', { style: 'display:flex;flex-direction:column;gap:12px' });
  const gerar = botao('', {
    onclick: () => {
      const itens = lista.filter(vaiNoDocumento);
      pedido.definir([...agrupar(itens, bairroDe)].map(([b, i]) => ({ bairro: b, itens: i })), location.hash);
      ir('#/dados');
    },
  });
  const atualizarBotao = () => {
    const itens = lista.filter(vaiNoDocumento);
    gerar.textContent = itens.length ? textoGerar(itens) : 'Marque um problema';
    gerar.disabled = !itens.length;
  };

  const barra = el('div', { class: 'fim', style: 'position:sticky;bottom:0;background:var(--fundo, #fff)' });
  const juntarFotos = botao('', {
    onclick: async () => {
      const escolhidos = juntando.map((id) => lista.find((o) => o.id === id));
      for (const o of juntar(escolhidos)) await salvarOcorrencia(o);
      const sairam = new Set(juntando.slice(1));
      juntando = null;
      lista = lista.filter((o) => !sairam.has(o.id));
      todas = todas.filter((o) => !sairam.has(o.id));
      desenhar(); desenharMapa();
    },
  });
  barra.append(el('p', { class: 'pequeno suave' }, 'Toque nas outras fotos do mesmo problema. Valem o tipo e o endereço da primeira.'),
    juntarFotos, botao('Cancelar', { onclick: () => { juntando = null; desenhar(); } }, 'claro'));

  const escolher = (id) => {
    juntando = juntando.includes(id) ? juntando.filter((x) => x !== id) : [...juntando, id];
    desenhar();
  };
  const abrirFoto = (o) => {
    const urls = [o.foto, marcaDe(o)].filter(Boolean).map((b) => URL.createObjectURL(b));
    return { partes: fotoMedida(o, ...urls), soltar: () => urls.forEach(URL.revokeObjectURL) };
  };
  /** Na lista: quanto resta de tinta na faixa. */
  const tinta = (o) => {
    const m = medicaoDe(o);
    return m && el('div', { class: 'tinta' }, el('b', {}, `Resta ${porcento(m.media)} da tinta`),
      el('div', { class: 'barra-tinta' }, el('i', { style: `width:${porcento(m.media)}` })),
      el('span', { class: 'pequeno suave' }, `${sumiram(m) || `Pior listra: ${porcento(m.pior)}`}.${o.marca ? ' Toque na foto para ver.' : ''}`));
  };
  const ampliar = (o) => {
    const { partes, soltar } = abrirFoto(o);
    const d = folha(el('div', { class: 'ampliada' }, medicaoDe(o) || contornoDe(o) ? el('h2', {}, nomeDe(o)) : null, ...partes,
      botao('Borrar área', { onclick: () => { d.close(); borrar(o); } }, 'texto'),
      botao('Fechar', { onclick: () => d.close() }, 'claro')));
    d.addEventListener('close', soltar);
  };
  async function borrar(o) {
    const nova = await borrarArea(o.foto);
    if (!nova) return;
    o.foto = nova;
    await salvarOcorrencia(o);
    desenhar();
  }

  /** A rua divide dois bairros e o GPS não deu certeza do lado: a pessoa escolhe. */
  const divisa = (o) => {
    const { outro, ...e } = o.endereco;
    const escolher = async (endereco) => {
      const vizinhos = mesmoLado(todas, o, endereco.bairro);
      o.endereco = endereco;
      for (const v of [o, ...vizinhos]) await salvarOcorrencia(v);
      if (vizinhos.length) avisar(`${endereco.bairro} também em ${plural(vizinhos.length, 'outro problema', 'outros problemas')} deste trecho da rua.`);
      desenhar();
    };
    return el('div', { class: 'divisa' },
      el('p', {}, 'O GPS não deu certeza do lado da rua. Qual é o bairro?'),
      el('div', {},
        el('button', { type: 'button', 'aria-label': `O bairro é ${e.bairro}`, onclick: () => escolher(e) }, e.bairro),
        el('button', { type: 'button', 'aria-label': `O bairro é ${outro.bairro}`, onclick: () => escolher({ ...e, ...outro }) }, outro.bairro)));
  };

  /** A IA achou uma lombada: só vira solicitação se a pessoa disser que a pintura está apagada. */
  const pintura = (o) => {
    const responder = async (resposta) => {
      Object.assign(o, { pintura: resposta, incluir: resposta === 'apagada' });
      await salvarOcorrencia(o);
      desenhar();
    };
    return el('div', { class: 'divisa' },
      el('p', {}, 'A pintura desta lombada está apagada?'),
      el('div', {},
        el('button', { type: 'button', onclick: () => responder('apagada') }, 'Sim, apagada'),
        el('button', { type: 'button', onclick: () => responder('boa') }, 'Não, está boa')));
  };

  const numeroRua = (o) => o.endereco?.numero ? `Próximo ao nº ${o.endereco.numero}` : 'Sem número';

  function desenhar() {
    // os novos primeiro; depois os já mapeados em outro dia e, no fim, os resolvidos
    marcarAnteriores(todas);
    const parte = (o) => (o.resolvido ? 2 : o.antes ? 1 : 0);
    lista.sort((a, b) => parte(a) - parte(b) || a.t - b.t);
    const SECOES = ['Novos', 'Já mapeados antes', 'Resolvidos'];
    const secao = (n) => el('h2', { class: 'subtitulo' }, `${SECOES[n]} (${lista.filter((o) => parte(o) === n).length})`);
    const separar = lista.some(parte);
    miniaturas.forEach(URL.revokeObjectURL);
    miniaturas = lista.map((o) => URL.createObjectURL(o.foto));
    const miniatura = (o) => {
      const url = URL.createObjectURL(o.foto);
      miniaturas.push(url);
      return el('img', { src: url, alt: 'Outra foto do mesmo problema', style: 'width:48px;height:48px;cursor:pointer', onclick: () => ampliar(o) });
    };
    const ruas = new Set(lista.map((o) => o.endereco?.rua || ''));
    const primeiro = lista[0]?.endereco;
    titulo.textContent = ruas.size === 1 && primeiro?.rua ? primeiro.rua : bairro;
    subtitulo.textContent = ruas.size === 1 && primeiro?.rua
      ? `${primeiro.bairro || SEM_BAIRRO}, CEP ${formatarCep(primeiro.cep)}. Desmarque o que não for problema.`
      : 'Desmarque o que não for problema.';
    const contagem = Object.keys(ORGAOS).map((id) => [id, lista.filter((o) => orgaoDe(o) === id).length]).filter(([, n]) => n);
    if (juntando || !contagem.some(([id]) => id === filtro)) filtro = null;
    const chip = (id, texto) => el('button', {
      type: 'button', 'aria-pressed': String(filtro === id), onclick: () => { filtro = id; desenhar(); },
    }, texto);
    filtros.hidden = contagem.length < 2 || !!juntando;
    filtros.replaceChildren(chip(null, `Todos · ${lista.length}`), ...contagem.map(([id, n]) => chip(id, `${ORGAOS[id].curto} · ${n}`)));
    const visiveis = lista.map((o, i) => [o, i]).filter(([o]) => !filtro || orgaoDe(o) === filtro);
    cartoes.replaceChildren(...visiveis.flatMap(([o, i], k) => [
      separar && (k === 0 || parte(o) !== parte(visiveis[k - 1][0])) ? secao(parte(o)) : null,
      el('div', { class: 'cartao ocorrencia' },
      el('img', { src: miniaturas[i], alt: `Foto de ${nomeDe(o)}`, onclick: () => (juntando ? escolher(o.id) : ampliar(o)) }),
      el('div', { class: 'meio' },
        el('h2', {}, `${i + 1}. ${nomeDe(o)}`),
        el('p', {}, ruas.size > 1 && o.endereco ? `${o.endereco.rua}, ${numeroRua(o).toLowerCase()}` : o.endereco ? numeroRua(o) : 'Sem endereço: toque em Corrigir'),
        tinta(o),
        contornoDe(o) ? el('p', { class: 'pequeno suave' }, `Toque na foto para ver a ${PINTADOS.includes(o.tipo) ? 'pintura gasta' : 'área danificada'}.`) : null,
        TIPOS[o.tipo].experimental && o.origem === 'ia' && !o.pintura
          ? el('p', { class: 'pequeno suave' }, 'Detecção experimental. Se não for problema, desmarque.') : null,
        o.pintura === 'conferir' && !juntando && !o.resolvido ? pintura(o) : null,
        o.endereco?.outro && !juntando ? divisa(o) : null,
        seloOrgao(orgaoDe(o)),
        textoGravidade(o) ? el('p', { class: 'urgencia' }, textoGravidade(o)) : null,
        o.resolvido ? el('p', { class: 'pequeno suave' }, `Resolvido em ${data(o.resolvido)}. Fica fora do documento.`)
          : o.antes ? el('p', { class: 'pequeno suave' }, `Já mapeado em ${data(o.antes)}.`) : null,
        o.mais ? el('p', { class: 'pequeno suave' }, `Mesmo problema em ${tudo(o).length} fotos:`) : null,
        o.mais ? el('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' }, o.mais.map(miniatura)) : null,
        juntando ? null : el('button', { type: 'button', class: 'ligacao', 'aria-label': `Corrigir ${nomeDe(o)}`, onclick: () => corrigir(o) }, 'Corrigir'),
        juntando ? null : el('button', {
          type: 'button', class: 'ligacao', style: 'margin-left:8px', 'aria-label': `Borrar área da foto de ${nomeDe(o)}`,
          onclick: () => borrar(o),
        }, 'Borrar área'),
        juntando || lista.length < 2 ? null : el('button', {
          type: 'button', class: 'ligacao', style: 'margin-left:8px', onclick: () => { juntando = [o.id]; desenhar(); },
        }, 'Juntar'),
        juntando || !o.mais ? null : el('button', {
          type: 'button', class: 'ligacao', style: 'margin-left:8px',
          onclick: async () => {
            const soltas = o.mais;
            o.mais = undefined;
            for (const m of soltas) { m.junto = ''; await salvarOcorrencia(m); }
            lista.push(...soltas);
            todas.push(...soltas);
            desenhar(); desenharMapa();
          },
        }, 'Separar')),
      juntando ? el('label', { class: 'caixa' }, el('input', {
        type: 'checkbox', checked: juntando.includes(o.id), 'aria-label': `Juntar ${nomeDe(o)}`, onchange: () => escolher(o.id),
      })) : o.resolvido || o.pintura === 'conferir' ? null : el('label', { class: 'caixa' }, el('input', {
        type: 'checkbox', checked: o.incluir, 'aria-label': `Incluir ${nomeDe(o)} no documento`,
        onchange: async (e) => {
          o.incluir = e.target.checked;
          const mudou = o.incluir && o.pintura === 'boa'; // marcou de novo: a pintura está apagada, sim
          if (mudou) o.pintura = 'apagada';
          atualizarBotao();
          await salvarOcorrencia(o);
          if (mudou) desenhar();
        },
      })))]).filter(Boolean));
    atualizarBotao();
    gerar.parentElement.hidden = !!juntando;
    barra.hidden = !juntando;
    if (juntando) {
      juntarFotos.textContent = `Juntar ${plural(juntando.length, 'foto escolhida', 'fotos escolhidas')}`;
      juntarFotos.disabled = juntando.length < 2;
    }
  }

  const mapa = el('div', { class: 'mapa', role: 'img', 'aria-label': 'Mapa dos problemas. Arraste um ponto para corrigir o lugar.' });
  function desenharMapa() {
    desfazerMapa();
    mapa.replaceChildren();
    desfazerMapa = criarMapa(mapa, {
      percursos,
      pontos: lista.map((o, i) => ({ o, i })).filter(({ o }) => comLocal(o)).map(({ o, i }) => ({
        lat: o.lat, lon: o.lon, rotulo: i + 1, nome: nomeDe(o), aoArrastar: (lat, lon) => mover(o, lat, lon),
      })),
    });
  }

  async function mover(o, lat, lon) {
    let e = await buscarEndereco(lat, lon).catch(() => null);
    if (e) e = await acentuar(e);
    Object.assign(o, { lat, lon, endereco: e || o.endereco });
    await salvarOcorrencia(o);
    const ordem = lista.map((x) => x.id).join();
    desenhar();
    if (lista.map((x) => x.id).join() !== ordem) desenharMapa(); // os números mudaram
    avisar(e ? `Agora em ${e.rua}` : 'Sem endereço nesse ponto. Use Corrigir.');
  }

  function corrigir(o) {
    const e = o.endereco || {};
    const campo = (id, rotuloTexto, valor, extra = {}) => el('div', { class: 'campo' },
      el('label', { for: `c-${id}` }, rotuloTexto), el('input', { id: `c-${id}`, name: id, value: valor || '', autocomplete: 'off', ...extra }));
    const tipo = el('select', { id: 'c-tipo', name: 'tipo' },
      Object.entries(TIPOS).map(([k, v]) => el('option', { value: k }, v.nome)));
    tipo.value = o.tipo;

    const indicado = sugerido(o), rodovia = rodoviaEm(o.lat, o.lon);
    const destino = el('fieldset', { class: 'destino' }, el('legend', {}, 'Para quem vai'),
      Object.entries(ORGAOS).map(([id, org]) => el('label', {},
        el('input', { type: 'radio', name: 'orgao', value: id, checked: orgaoDe(o) === id }),
        el('span', { class: 'duas' }, el('b', {}, org.curto), el('span', {}, org.detalhe)),
        rodovia && id === indicado ? el('em', {}, 'Sugerido') : null)),
      rodovia ? el('p', { class: 'nota' }, `O GPS indica que o ponto está na ${rodovia.r}. Perto de marginal ou viaduto, confira antes de enviar.`) : null);

    const medida = marcaDe(o) || medicaoDe(o) ? abrirFoto(o) : null;
    const form = el('form', {},
      el('h2', {}, 'Corrigir'),
      medida ? el('div', { class: 'ampliada' }, ...medida.partes) : null,
      el('div', { class: 'campo' }, el('label', { for: 'c-tipo' }, 'Tipo de problema'), tipo),
      campo('rua', 'Rua', e.rua, { maxLength: 120 }),
      el('div', { class: 'dois' },
        campo('numero', 'Número próximo', e.numero, { inputMode: 'numeric', maxLength: 6 }),
        campo('cep', 'CEP', formatarCep(e.cep), { inputMode: 'numeric', maxLength: 9 })),
      campo('bairro', 'Bairro', e.bairro, { maxLength: 100 }),
      campo('obs', 'Observação (opcional)', o.obs, { maxLength: 120 }),
      destino,
      el('label', { class: 'marcar-linha' }, el('input', { type: 'checkbox', name: 'urgente', checked: !!o.urgente }), 'É urgente'),
      el('label', { class: 'marcar-linha' }, el('input', { type: 'checkbox', name: 'escola', checked: !!o.escola }), 'Perto de escola ou hospital'),
      comLocal(o) ? el('a', { class: 'botao texto', target: '_blank', rel: 'noopener', href: `https://www.google.com/maps/search/?api=1&query=${o.lat},${o.lon}` }, 'Ver no Google Maps') : null,
      el('button', { class: 'botao', type: 'submit' }, 'Salvar'),
      botao(o.resolvido ? 'Reabrir: não foi resolvido' : 'Marcar como resolvido', {
        onclick: async () => {
          for (const x of resolver(todas, o, o.resolvido ? null : Date.now())) await salvarOcorrencia(x);
          d.close();
          desenhar();
          desenharMapa(); // os números mudaram
        },
      }, 'claro'),
      botao('Apagar este registro', {
        onclick: async () => {
          if (!confirm(o.mais ? `Apagar este problema e as ${tudo(o).length} fotos?` : 'Apagar este registro e a foto?')) return;
          for (const x of tudo(o)) await apagarOcorrencia(x.id);
          lista = lista.filter((x) => x !== o);
          d.close();
          if (!lista.length) { ir(`#/resumo/${dia}`); return; }
          desenhar(); desenharMapa();
        },
      }, 'perigo'));
    const d = folha(form);
    if (medida) d.addEventListener('close', medida.soltar);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const v = Object.fromEntries(new FormData(form));
      // registro antigo: guarda o que a IA tinha dito antes de trocar
      if (v.tipo !== o.tipo && o.origem === 'ia' && !o.tipoIA) o.tipoIA = o.tipo;
      // não era lombada: a pergunta sobre a pintura perde o sentido
      if (v.tipo !== o.tipo && o.pintura) { o.incluir = o.incluir || o.pintura !== 'apagada'; o.pintura = ''; }
      o.tipo = v.tipo;
      o.obs = v.obs.trim();
      // só guarda a escolha quando ela contraria o GPS
      o.orgao = v.orgao === indicado ? '' : v.orgao;
      o.urgente = !!v.urgente;
      o.escola = !!v.escola;
      const endereco = { rua: v.rua.trim(), numero: digitos(v.numero), bairro: v.bairro.trim(), cep: digitos(v.cep), cidade: e.cidade || 'João Pessoa', uf: e.uf || 'PB' };
      o.endereco = endereco.rua || endereco.bairro ? endereco : null;
      await salvarOcorrencia(o);
      d.close();
      desenhar(); desenharMapa();
    });
  }

  raiz.append(voltar(`#/resumo/${dia}`, 'flutua'), mapa,
    el('div', { class: 'corpo folha-conteudo' }, titulo, subtitulo, filtros, cartoes, el('div', { class: 'fim' }, gerar), barra));
  desenhar();
  desenharMapa();
  return () => { desfazerMapa(); miniaturas.forEach(URL.revokeObjectURL); };
}
