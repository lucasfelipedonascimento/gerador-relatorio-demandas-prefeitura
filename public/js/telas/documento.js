/** Dados de quem solicita, envio para o servidor e download do Word/PDF. */
import { TIPOS, canvasParaBlob, comprimir, data, digitos, el, formatarCep, plural, emCanvas } from '/js/util.js';
import { avisar, botao, folha, ir, svg, topo, voltar } from '/js/ui.js';
import { consultarCep } from '/js/enderecos.js';
import { duplasDeRuas, porRua, textoGravidade, tudo } from '/js/ocorrencias.js';
import { guardarSolicitacao } from '/js/historico.js';
import { borrarRostos } from '/js/ia.js';
import { ORGAOS, orgaoDe } from '/js/orgaos.js';

const MAX_FOTOS = 10;
const LIMITE_ENVIO = 4_000_000; // a Vercel aceita cerca de 4,5 MB por requisição
const PRESETS = [[1280, 0.72], [1000, 0.6], [800, 0.5], [640, 0.42], [480, 0.42], [400, 0.38]];
const GUARDADOS = 'rua-em-dia:dados';
const ABERTURA = 'Solicito providências para os problemas abaixo, registrados por fotografia.';
const REGIOES = Array.from({ length: 14 }, (_, i) => `${i + 1}ª Região`);

/** O que será documentado; vem das telas de resumo e revisão. */
export const pedido = {
  grupos: [], origem: '#/', abertura: '',
  definir(grupos, origem, abertura = '') { this.grupos = grupos; this.origem = origem; this.abertura = abertura; },
};
let resultado = null; // só na memória: some ao recarregar a página
let rascunho = null; // o que foi digitado, para não perder ao voltar de tela

const maskCpf = (v) => digitos(v).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2');
const maskTel = (v) => {
  const d = digitos(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  const corte = d.length <= 10 ? 6 : 7;
  return `(${d.slice(0, 2)}) ${d.slice(2, corte)}-${d.slice(corte)}`;
};

function cpfValido(c) {
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  return [9, 10].every((n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += +c[i] * (n + 1 - i);
    return ((s * 10) % 11) % 10 === +c[n];
  });
}

function lembrados() {
  try { return JSON.parse(localStorage.getItem(GUARDADOS)) || null; } catch (_) { return null; }
}

const nomeRua = (itens) => itens[0].endereco?.rua || 'Sem rua identificada';

/** Um documento por órgão, com tudo dele ou dividido em até 2 ruas próximas. O mapeamento não tem limite de 10 fotos. */
function emDocumentos(grupos, separados) {
  const todos = [...grupos].sort((a, b) => a.bairro.localeCompare(b.bairro)).flatMap((g) => g.itens);
  const porOrgao = Object.keys(ORGAOS).map((orgao) => [orgao, todos.filter((o) => orgaoDe(o) === orgao)]).filter(([, i]) => i.length);
  return porOrgao.flatMap(([orgao, itens]) => {
    // mesma rua junta, no texto e nas fotos
    const partes = separados ? duplasDeRuas(itens).map((ruas) => ({ ruas: ruas.map(nomeRua).join(' e '), itens: ruas.flat() }))
      : [{ ruas: null, itens: porRua(itens).flat() }];
    return partes.map((p) => {
      const nome = [porOrgao.length > 1 && ORGAOS[orgao].curto, partes.length > 1 && p.ruas].filter(Boolean).join(': ');
      return { orgao, nome: nome || null, itens: p.itens };
    });
  });
}

const numeros = (n) => (n.length > 1 ? `fotos ${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : `foto ${n[0]}`);

/** Um bloco por rua (nome, CEP e bairro) com os problemas em tópicos. */
function textoDemanda(abertura, itens) {
  let foto = 0; // mesma numeração das legendas
  const blocos = porRua(itens).map((grupo) => {
    // o IBGE não tem acentos: se algum registro já veio com a grafia correta, usa essa
    const e = (grupo.find((o) => /[^\x00-\x7f]/.test(o.endereco?.rua || '')) || grupo[0]).endereco;
    const ceps = [...new Set(grupo.map((o) => o.endereco?.cep).filter(Boolean))].map(formatarCep);
    const titulo = [e?.rua || 'Local sem rua identificada', ceps.length && `${ceps.length > 1 ? 'CEPs' : 'CEP'} ${ceps.join(' e ')}`, e?.bairro].filter(Boolean).join(', ');
    const topicos = grupo.map((o) => {
      const coordenadas = o.lat !== null ? `coordenadas ${o.lat.toFixed(5)}, ${o.lon.toFixed(5)}` : 'local não informado';
      const onde = !o.endereco?.rua ? `, ${coordenadas}` : o.endereco.numero ? `, próximo ao nº ${o.endereco.numero}` : '';
      return `- ${TIPOS[o.tipo].nome}${onde} (${data(o.t)}, ${numeros(tudo(o).map(() => ++foto))}).${o.antes ? ` Já registrado em ${data(o.antes)}.` : ''}${o.urgente ? ' Urgente.' : ''}${o.escola ? ' Perto de escola ou hospital.' : ''}${o.obs ? ` Obs.: ${o.obs}` : ''}`;
    });
    return [titulo, ...topicos].join('\n');
  });
  return [abertura.trim(), ...blocos].join('\n\n');
}

const legenda = (o, i) => {
  const e = o.endereco;
  const onde = e?.rua ? `. ${e.rua}${e.numero ? `, nº ${e.numero}` : ''}` : '';
  return `Foto ${i + 1}: ${TIPOS[o.tipo].nome}${onde}`.slice(0, 160);
};

/** Uma entrada por foto; `problema` diz quais são do mesmo. */
const porFoto = (itens) => itens.flatMap((o, problema) => tudo(o).map((f) => ({ o, f, problema })));

/** Os mesmos registros em campos separados, para o servidor montar o resumo e os cartões. */
const ocorrencias = (entradas) => JSON.stringify(entradas.map(({ o, f, problema }) => ({
  problema, tipo: TIPOS[o.tipo].nome, rua: o.endereco?.rua || '', numero: o.endereco?.numero || '', bairro: o.endereco?.bairro || '',
  cep: o.endereco?.cep || '', quando: data(f.t), anterior: o.antes ? data(o.antes) : '', lat: o.lat, lon: o.lon, obs: o.obs || '', gravidade: textoGravidade(o),
})));

const b64Blob = (b64, tipo) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: tipo });
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Comprime as fotos até caberem no limite de envio. */
async function prepararImagens(fotos, print) {
  for (const [px, q] of PRESETS) {
    const prontas = [];
    for (const f of fotos) prontas.push(await comprimir(f.blob, px, q, f.caixas));
    const app = print ? await comprimir(print, px, q) : null;
    if (prontas.reduce((s, b) => s + b.size, app?.size || 0) <= LIMITE_ENVIO) return { prontas, app };
  }
  throw new Error('As fotos ficaram grandes demais. Remova algumas e tente novamente.');
}

export function dados(raiz, manual) {
  if (!manual && !pedido.grupos.length) { ir('#/'); return undefined; }
  const guardado = lembrados();
  // o protocolo e o texto de abertura são de um pedido só: não passam para o próximo
  const assunto = manual ? 'manual' : pedido.grupos.flatMap((g) => g.itens.map((o) => o.id)).join();
  const salvo = rascunho
    ? { ...rascunho, ...(rascunho.assunto === assunto ? {} : { protocolo: '', abertura: '' }) }
    : guardado;
  const fotos = []; // modo manual: {blob, url}
  let printApp = null, quem = salvo?.solicitante || 'cidadao', vivo = true, separados = false;
  const campos = {};

  function campo(id, rotuloTexto, props = {}, ajuda = null, tag = 'input') {
    const entrada = el(tag, { id, name: id, ...props });
    if (salvo?.[id]) entrada.value = salvo[id];
    const erro = el('p', { class: 'erro', id: `erro-${id}` });
    const caixa = el('div', { class: 'campo' }, el('label', { for: id }, rotuloTexto), entrada, ajuda, erro);
    entrada.setAttribute('aria-describedby', `erro-${id}`);
    entrada.addEventListener('input', () => marcarErro(id, ''));
    campos[id] = { entrada, erro, caixa };
    return caixa;
  }
  function marcarErro(id, mensagem) {
    const c = campos[id];
    if (!c) return;
    c.erro.textContent = mensagem || '';
    c.caixa.classList.toggle('invalido', !!mensagem);
    c.entrada?.setAttribute('aria-invalid', String(!!mensagem));
  }
  const mascara = (id, fn) => campos[id].entrada.addEventListener('input', (e) => { e.target.value = fn(e.target.value); });

  // ---------- quem solicita ----------
  const regiao = campo('regiao', 'Região do Conselho de Participação Popular', {}, null, 'select');
  campos.regiao.entrada.append(
    el('option', { value: '' }, 'Selecione a região'),
    ...REGIOES.map((r) => el('option', { value: r }, r)));
  campos.regiao.entrada.value = REGIOES.includes(salvo?.regiao) ? salvo.regiao : '';
  const aba = (id, texto) => el('button', { type: 'button', onclick: () => escolher(id) }, texto);
  const abas = { cidadao: aba('cidadao', 'Cidadão'), conselheiro: aba('conselheiro', 'Conselheiro') };
  function escolher(id) {
    quem = id;
    for (const [k, b] of Object.entries(abas)) b.setAttribute('aria-pressed', String(k === id));
    regiao.hidden = id !== 'conselheiro';
  }

  const ajudaCep = el('p', { class: 'pequeno suave' }, 'Preenche o endereço e o bairro.');
  const formulario = [
    campo('nome', 'Nome completo', { autocomplete: 'name', maxLength: 120 }),
    el('div', { class: 'dois' },
      campo('cpf', 'CPF', { inputMode: 'numeric', placeholder: '000.000.000-00', maxLength: 14 }),
      campo('telefone', 'WhatsApp', { type: 'tel', autocomplete: 'tel-national', placeholder: '(83) 90000-0000', maxLength: 15 })),
    campo('cep', 'CEP da sua casa', { inputMode: 'numeric', autocomplete: 'postal-code', placeholder: '58000-000', maxLength: 9 }, ajudaCep),
    campo('endereco', 'Endereço com número', { autocomplete: 'street-address', maxLength: 200, placeholder: 'Rua e número' }),
    campo('bairro', 'Bairro', { maxLength: 100 }),
  ];
  mascara('cpf', maskCpf);
  mascara('telefone', maskTel);
  mascara('cep', formatarCep);
  campos.cep.entrada.addEventListener('input', async () => {
    const cep = digitos(campos.cep.entrada.value);
    if (cep.length !== 8) { ajudaCep.textContent = 'Preenche o endereço e o bairro.'; return; }
    ajudaCep.textContent = 'Buscando CEP…';
    const d = await consultarCep(cep);
    if (!vivo || digitos(campos.cep.entrada.value) !== cep) return;
    if (!d) { ajudaCep.textContent = 'CEP não encontrado ou sem internet. Preencha o endereço.'; return; }
    if (d.logradouro) { campos.endereco.entrada.value = d.logradouro; marcarErro('endereco', ''); }
    if (d.bairro) { campos.bairro.entrada.value = d.bairro; marcarErro('bairro', ''); }
    ajudaCep.textContent = `${d.localidade}/${d.uf}. Confira e acrescente o número da casa.`;
  });

  // ---------- demanda e fotos ----------
  const extras = [];
  if (manual) {
    const grade = el('div', { class: 'miniaturas' });
    const desenharFotos = () => grade.replaceChildren(...fotos.map((f) => el('div', {},
      el('img', { src: f.url, alt: 'Foto escolhida' }),
      el('button', {
        type: 'button', 'aria-label': 'Remover foto',
        onclick: () => { URL.revokeObjectURL(f.url); fotos.splice(fotos.indexOf(f), 1); desenharFotos(); },
      }, '×'))));
    const escolha = el('input', {
      type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true,
      onchange: async (e) => {
        const arquivos = [...e.target.files];
        e.target.value = '';
        marcarErro('fotos', arquivos.length + fotos.length > MAX_FOTOS ? `No máximo ${MAX_FOTOS} fotos.` : '');
        for (const a of arquivos) {
          if (fotos.length >= MAX_FOTOS) break;
          try {
            const limpa = await borrarRostos(await emCanvas(a));
            const blob = await canvasParaBlob(limpa, 0.82);
            if (fotos.length < MAX_FOTOS) fotos.push({ blob, url: URL.createObjectURL(blob) });
            desenharFotos();
          } catch (_) { marcarErro('fotos', 'Não foi possível preparar uma das imagens. Use JPG, PNG ou WebP; na primeira vez é preciso internet.'); }
        }
      },
    });
    const erro = el('p', { class: 'erro' });
    const caixa = el('div', { class: 'campo' },
      el('span', { style: 'font-weight:600' }, 'Fotos do problema'),
      el('label', { class: 'arquivo' }, `Adicionar fotos (até ${MAX_FOTOS})`, escolha), grade, erro);
    campos.fotos = { erro, caixa, entrada: escolha };
    extras.push(campo('demanda', 'Descreva sua demanda', { maxLength: 5000 }, null, 'textarea'), caixa);
  } else {
    const abertura = campo('abertura', 'Texto de abertura', { maxLength: 1000 }, el('p', { class: 'pequeno suave' }, 'O resumo dos problemas, com os endereços, entra logo abaixo.'), 'textarea');
    campos.abertura.entrada.value = salvo?.abertura || pedido.abertura || ABERTURA;
    extras.push(el('details', {}, el('summary', {}, 'Ver o texto do documento'), abertura));
  }

  // ---------- um documento ou vários ----------
  const orgaos = manual ? [] : [...new Set(pedido.grupos.flatMap((g) => g.itens).map(orgaoDe))];
  if (orgaos.length > 1) {
    extras.push(el('p', { class: 'nota' }, `Sai um documento para cada órgão: ${orgaos.map((o) => ORGAOS[o].curto).join(', ')}.`));
  }
  const variasRuas = !manual && porRua(pedido.grupos.flatMap((g) => g.itens)).length > 2;
  if (variasRuas) {
    const nota = el('p', { class: 'pequeno suave' });
    const modos = [[false, 'Um só'], [true, 'Separados']].map(([valorModo, texto]) => el('button', {
      type: 'button', onclick: () => escolherModo(valorModo),
    }, texto));
    function escolherModo(novo) {
      separados = novo;
      modos.forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === separados)));
      const n = emDocumentos(pedido.grupos, separados).length;
      nota.textContent = separados ? `${n} documentos, com até 2 ruas próximas em cada.`
        : orgaos.length > 1 ? 'Todas as ruas de cada órgão no mesmo documento.' : 'Todas as ruas no mesmo documento.';
    }
    escolherModo(false);
    extras.push(el('div', { class: 'campo' }, el('span', { style: 'font-weight:600' }, 'Documentos'), el('div', { class: 'abas' }, modos), nota));
  }

  const nomePrint = el('span', {}, 'Adicionar o print');
  extras.push(el('details', {},
    el('summary', {}, 'Protocolo e print (opcional)'),
    campo('protocolo', 'Protocolo no app “João Pessoa na Palma da Mão”', { maxLength: 60, autocomplete: 'off' }),
    el('label', { class: 'arquivo', style: 'margin-top:12px' }, nomePrint, el('input', {
      type: 'file', accept: 'image/jpeg,image/png,image/webp',
      onchange: (e) => { printApp = e.target.files[0] || null; nomePrint.textContent = printApp ? `Print: ${printApp.name}` : 'Adicionar o print'; },
    }))));
  // ---------- envio ----------
  const lembrar = el('input', { type: 'checkbox', checked: !!guardado });
  lembrar.addEventListener('change', () => { if (!lembrar.checked) localStorage.removeItem(GUARDADOS); });
  const alerta = el('p', { class: 'alerta', role: 'alert', hidden: true });
  const enviar = el('button', { class: 'botao', type: 'submit' }, 'Gerar Word e PDF');
  const valor = (id) => campos[id]?.entrada.value || '';

  function validar(documentos) {
    const e = {};
    if (quem === 'conselheiro' && !valor('regiao')) e.regiao = 'Selecione a sua região.';
    const nome = valor('nome').trim();
    if (nome.length < 5 || !nome.includes(' ')) e.nome = 'Informe o nome completo.';
    if (!cpfValido(digitos(valor('cpf')))) e.cpf = 'CPF inválido.';
    const t = digitos(valor('telefone'));
    if (![10, 11].includes(t.length) || (t.length === 11 && t[2] !== '9')) e.telefone = 'Use DDD + número.';
    if (digitos(valor('cep')).length !== 8) e.cep = 'CEP inválido.';
    if (valor('endereco').trim().length < 3) e.endereco = 'Informe o endereço.';
    if (valor('bairro').trim().length < 2) e.bairro = 'Informe o bairro.';
    if (manual) {
      if (valor('demanda').trim().length < 10) e.demanda = 'Descreva a demanda (mínimo de 10 letras).';
      if (!fotos.length) e.fotos = 'Adicione ao menos uma foto.';
    } else if (documentos.some((d) => textoDemanda(valor('abertura'), d.itens).length > 40000)) {
      e.abertura = 'O texto passou do limite. Gere documentos separados ou encurte as observações.';
    }
    return e;
  }

  function mostrarErros(erros) {
    Object.keys(campos).forEach((id) => marcarErro(id, erros[id]));
    const primeiro = Object.keys(erros).find((id) => campos[id]);
    if (!primeiro) return;
    const { caixa, entrada } = campos[primeiro];
    caixa.closest('details')?.setAttribute('open', '');
    caixa.scrollIntoView({ block: 'center' });
    entrada.focus({ preventScroll: true });
  }

  async function gerarUm(documento, numero) {
    const itens = documento ? documento.itens : null;
    const entradas = itens ? porFoto(itens) : [];
    const { prontas, app } = await prepararImagens(itens ? entradas.map(({ f }) => ({ blob: f.foto, caixas: f.caixa ? [f.caixa, ...(f.outras || [])] : [] })) : fotos, printApp);
    const fd = new FormData();
    fd.append('solicitante', quem);
    fd.append('regiao', quem === 'conselheiro' ? valor('regiao') : '');
    for (const id of ['nome', 'cpf', 'cep', 'endereco', 'bairro', 'telefone']) fd.append(id, valor(id));
    const orgao = documento?.orgao || 'mun';
    fd.append('orgao', orgao);
    // o protocolo e o print são do app da prefeitura
    fd.append('protocolo', orgao === 'mun' ? valor('protocolo') : '');
    fd.append('demanda', itens ? textoDemanda(valor('abertura'), itens) : valor('demanda'));
    prontas.forEach((b, i) => {
      fd.append('fotos', b, `foto${i + 1}.jpg`);
      fd.append('legendas', itens ? legenda(entradas[i].o, i) : '');
    });
    if (app && orgao === 'mun') fd.append('print', app, 'print.jpg');

    if (itens) {
      fd.append('mapeado', '1');
      fd.append('abertura', valor('abertura').trim());
      fd.append('ocorrencias', ocorrencias(entradas));
    }

    // com muitas fotos, Word e PDF vêm em pedidos separados para caberem no limite do servidor
    const json = {};
    for (const formato of prontas.length > MAX_FOTOS ? ['docx', 'pdf'] : ['']) {
      fd.set('formato', formato);
      let resposta;
      try { resposta = await fetch('/api/gerar', { method: 'POST', body: fd }); } catch (_) {
        throw new Error('Sem internet. O documento precisa de conexão para ser gerado. Os registros continuam salvos.');
      }
      const parte = await resposta.json().catch(() => null);
      if (!resposta.ok || !parte) {
        if (parte?.errors) { mostrarErros(parte.errors); throw new Error(Object.values(parte.errors).join(' ')); }
        if (resposta.status === 413) throw new Error('Os arquivos passaram do limite de envio. Gere documentos separados ou use menos fotos.');
        throw new Error(parte?.error || 'Erro ao gerar o documento. Tente novamente.');
      }
      Object.assign(json, parte);
    }
    const sufixo = documento?.nome ? `_${numero}_${documento.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 60).replace(/_+$/, '')}` : '';
    const arquivo = (a, tipo) => new File([b64Blob(a.base64, tipo)], a.filename.replace(/(\.\w+)$/, `${sufixo}$1`), { type: tipo });
    return { pdf: arquivo(json.pdf, 'application/pdf'), docx: arquivo(json.docx, DOCX) };
  }

  /** Antes de gerar, a pessoa declara que conferiu tudo. */
  const confirmar = (quantos) => new Promise((ok) => {
    let sim = false;
    const d = folha(
      el('h2', {}, 'Confirme antes de gerar'),
      el('p', {}, quantos === 1
        ? 'Declaro que verifiquei e analisei a solicitação e que ela realmente procede.'
        : `Declaro que verifiquei e analisei todas as ${quantos} solicitações e que todas realmente procedem.`),
      botao('Confirmo e quero gerar', { onclick: () => { sim = true; d.close(); } }),
      botao('Voltar e revisar', { onclick: () => d.close() }, 'texto'));
    d.addEventListener('close', () => ok(sim));
  });

  const form = el('form', { class: 'corpo moldura', noValidate: true },
    el('h1', { class: 'titulo' }, 'Quem está solicitando?'),
    el('div', { class: 'abas' }, abas.cidadao, abas.conselheiro),
    regiao,
    formulario,
    extras,
    el('label', { class: 'marcar-linha' }, lembrar, 'Lembrar meus dados neste celular'),
    el('div', { class: 'fim' }, alerta, enviar,
      el('p', { class: 'pequeno suave centro' }, 'Seus dados servem só para montar o documento. O servidor não guarda nada.')));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (enviar.disabled) return;
    alerta.hidden = true;
    const documentos = manual ? [null] : emDocumentos(pedido.grupos, separados);
    const erros = validar(documentos);
    mostrarErros(erros);
    if (Object.keys(erros).length) return;
    // cada foto de um preenchimento sem mapear vai no mesmo pedido
    if (!await confirmar(manual ? 1 : documentos.reduce((s, d) => s + d.itens.length, 0))) return;

    if (lembrar.checked) {
      localStorage.setItem(GUARDADOS, JSON.stringify({ solicitante: quem, ...Object.fromEntries(['regiao', 'nome', 'cpf', 'telefone', 'cep', 'endereco', 'bairro'].map((id) => [id, valor(id)])) }));
    }
    rascunho = { assunto, solicitante: quem, ...Object.fromEntries(['regiao', 'nome', 'cpf', 'telefone', 'cep', 'endereco', 'bairro', 'protocolo', 'demanda', 'abertura'].filter((id) => campos[id]).map((id) => [id, valor(id)])) };
    enviar.disabled = true;
    try {
      const prontos = [];
      for (const [i, documento] of documentos.entries()) {
        enviar.textContent = documentos.length > 1 ? `Gerando ${i + 1} de ${documentos.length}…` : 'Gerando documento…';
        const arquivos = await gerarUm(documento, i + 1);
        const itens = documento?.itens;
        guardarSolicitacao({
          id: `${Date.now()}-${i}`, quando: Date.now(), orgao: documento?.orgao || 'mun',
          protocolo: (documento?.orgao || 'mun') === 'mun' ? valor('protocolo').trim() : '',
          ruas: itens ? porRua(itens).map(nomeRua) : [], registros: itens ? itens.map((o) => o.id) : [], total: itens?.length || 0,
        });
        prontos.push({
          titulo: documento?.nome || 'Solicitação',
          orgao: documento?.orgao || 'mun', total: itens?.length || 0,
          solicitante: quem === 'cidadao' ? 'Cidadão(ã)' : `Conselheiro de Participação Popular, ${valor('regiao')}`,
          nome: valor('nome').trim(),
          demanda: itens ? textoDemanda(valor('abertura'), itens) : valor('demanda').trim(),
          fotos: (itens ? porFoto(itens).map(({ f }) => f.foto) : fotos.map((f) => f.blob)).slice(0, 2),
          ...arquivos,
        });
      }
      if (!vivo) return;
      resultado = prontos;
      ir('#/pronto');
    } catch (e) {
      console.error(e);
      alerta.textContent = e.message || 'Erro inesperado.';
      alerta.hidden = false;
      alerta.scrollIntoView({ block: 'center' });
    } finally {
      enviar.disabled = false;
      enviar.textContent = 'Gerar Word e PDF';
    }
  });

  raiz.append(topo(manual ? '#/' : pedido.origem, manual ? 'Preencher sem mapear' : 'Gerar documento'), form);
  escolher(quem);
  return () => { vivo = false; fotos.forEach((f) => URL.revokeObjectURL(f.url)); };
}

export function pronto(raiz) {
  if (!resultado?.length) { ir('#/'); return undefined; }
  const urls = [];
  const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const primeiro = resultado[0];

  async function compartilhar(arquivos) {
    try { await navigator.share({ files: arquivos, title: 'Solicitação de providências' }); } catch (e) {
      if (e.name !== 'AbortError') avisar('Não foi possível compartilhar. Baixe o arquivo.');
    }
  }

  const bloco = (d) => {
    const org = ORGAOS[d.orgao];
    const ruas = d.titulo.replace(`${org.curto}: `, '');
    return el('div', { class: 'cartao documento' },
      el('div', { class: 'cabeca' }, el('span', { class: `orgao ${d.orgao}` }, org.selo),
        d.total ? el('span', { class: 'pequeno suave' }, plural(d.total, 'problema', 'problemas')) : null),
      el('strong', {}, org.para),
      resultado.length > 1 && ![org.curto, 'Solicitação'].includes(ruas) ? el('p', { class: 'pequeno' }, ruas) : null,
      el('p', { class: 'pequeno suave' }, 'Como enviar: ',
        org.url ? el('a', { href: org.url, target: '_blank', rel: 'noopener' }, org.canal) : org.canal),
      el('div', { class: 'lado' },
        botao('Word', { href: url(d.docx), download: d.docx.name }, 'claro'),
        botao('PDF', { href: url(d.pdf), download: d.pdf.name })),
      navigator.canShare?.({ files: [d.pdf] }) ? botao('Compartilhar', { onclick: () => compartilhar([d.pdf]) }, 'texto') : null);
  };

  const [primeiraLinha, ...resto] = primeiro.demanda.split('\n').filter(Boolean);
  const folhaPapel = el('div', { class: 'folha-papel', 'aria-hidden': 'true' },
    el('span', {}, el('strong', {}, 'Solicitante: '), primeiro.solicitante),
    el('span', {}, el('strong', {}, 'Nome: '), primeiro.nome),
    el('span', {}, el('strong', {}, 'Demanda: '), primeiraLinha.slice(0, 150)),
    resto.slice(0, 2).map((l) => el('span', {}, l.slice(0, 70) + (l.length > 70 ? '…' : ''))),
    el('div', { class: 'fotos' }, primeiro.fotos.map((f) => el('img', { src: url(f), alt: '' }))));

  raiz.classList.add('pronto');
  raiz.append(
    el('div', { class: 'palco' },
      svg('<svg width="352" height="352" viewBox="0 0 352 352" aria-hidden="true"><circle cx="176" cy="176" r="176" fill="#ffb81c"/></svg>'),
      el('div', { class: 'topo' }, voltar(pedido.grupos.length ? '#/dados' : '#/dados/manual')),
      el('h1', {}, resultado.length > 1 ? `${resultado.length} documentos prontos` : 'Documento pronto'),
      folhaPapel),
    el('div', { class: 'corpo' },
      el('p', { class: 'suave centro' }, `Baixe agora: ${resultado.length > 1 ? 'eles não ficam salvos' : 'ele não fica salvo'} no servidor.`),
      resultado.map(bloco),
      el('div', { class: 'fim' }, botao('Voltar ao início', { href: '#/' }, 'texto'))));
  return () => urls.forEach(URL.revokeObjectURL);
}
