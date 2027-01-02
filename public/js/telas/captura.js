/** Mapeando: a câmera olha a rua, a IA procura problemas e o GPS dá o endereço. */
import { CONTORNOS, TIPOS, canvasParaBlob, el, metros, plural, textoEndereco } from '/js/util.js';
import { avisar, botao, folha, folhaDeCores, icone, ir, voltar } from '/js/ui.js';
import { apagarSessao, listarTodasOcorrencias, salvarOcorrencia, salvarSessao } from '/js/banco.js';
import { acentuar, buscarEndereco } from '/js/enderecos.js';
import { criarGps } from '/js/posicao.js';
import { SUMIDAS, evidente } from '/js/tinta.js';
import { analisar, borrarRostos, carregarIA, completarFaixa } from '/js/ia.js';
import { agrupar, bairroDe, diaDe } from '/js/ocorrencias.js';

const INTERVALO = 350; // ms entre o começo de uma análise e o da outra
const PARADO = 2; // m/s: abaixo disso dá para olhar mais coisas em cada foto
const ANDANDO = 5; // m/s: a partir daqui a faixa de pedestre passa depressa demais para uma leitura só
const METROS_ENTRE_QUADROS = 8; // dos quadros que passaram durante a leitura, um a cada tantos metros é olhado, só para faixa
const QUADROS_GUARDADOS = 6;
const PARTE_DA_LEITURA = 0.5; // esses quadros gastam até isso do tempo da última leitura: mais que isso atrasaria os outros problemas
const ENTRE_FAIXAS = 3000; // ms: folga entre as contas da faixa de um lado ao outro, quando a medição comum não viu desgaste
const CONF_DIRETA = 0.65; // acima disso basta um quadro; abaixo, 2 dos últimos 3
const LISTRAS_CERTAS = 4; // de carro não há segunda foto: tantas listras medidas já confirmam a faixa, mesmo com menos certeza
const CONF_SUJEIRA = 0.8, SUJEIRA = ['entulho', 'lixo']; // olhados em toda foto: dá tempo de ver duas vezes, e a foto tremida engana uma
const RAIO_REPETIDO = 20; // m: o mesmo tipo de problema nesse raio é o mesmo problema
// visto sem interrupção enquanto o carro anda também é o mesmo problema
const FOLGA_CONTINUA = 5000; // ms sem ver até considerar que passou; em aparelho lento, três leituras
const RAIO_CONTINUO = 60; // m
const PRECISAO_MAX = 60; // m: GPS pior que isso não registra sozinho
const IDADE_MAX = 60000; // ms: posição velha demais não vale
const MESMA_CENA = 0.65; // semelhança entre a foto analisada e o que a câmera mostra agora; fotos diferentes ficam abaixo disso
const PASSO_PERCURSO = 8; // m entre pontos do caminho
const MARCAVEIS = ['buraco', 'rachadura', 'lixo', 'entulho', 'mato', 'bueiro', 'iluminacao', 'faixa', 'linha', 'ciclofaixa', 'lombada', 'semaforo', 'sinalizacao', 'pichacao', 'placa', 'calcamento', 'calcada', 'poda', 'alagamento', 'esgoto'];

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** A imagem em 24 x 24 tons de cinza, com média zero, para comparar cenas. */
function miniatura(fonte) {
  const c = document.createElement('canvas'); c.width = 24; c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(fonte, 0, 0, 24, 24);
  const px = g.getImageData(0, 0, 24, 24).data, v = Array.from({ length: 576 }, (_, i) => 0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]);
  const media = v.reduce((a, b) => a + b) / 576, w = v.map((x) => x - media), norma = Math.hypot(...w) || 1;
  return w.map((x) => x / norma);
}
const parecidas = (a, b) => { const x = miniatura(a), y = miniatura(b); return x.reduce((s, v, i) => s + v * y[i], 0) >= MESMA_CENA; };

export async function captura(raiz) {
  const sessao = { id: crypto.randomUUID(), inicio: Date.now(), fim: null, percurso: [], leituras: [] };
  const hoje = diaDe(sessao.inicio);
  const todas = await listarTodasOcorrencias().catch(() => []);
  const anteriores = todas.filter((o) => diaDe(o.t) === hoje);
  const deOutrosDias = todas.filter((o) => diaDe(o.t) !== hoje && o.incluir && !o.resolvido && o.lat !== null);
  const desta = [];

  let vivo = true, stream = null, relogioGps = null, trava = null, iaPronta = false;
  let pos = null, pontoEndereco = null, salvoEm = 0, ultimoEm = 0, folhaAberta = null, sumir = 0, desenhos = [];
  let leitura = 0, contando = false, contouEm = 0, ultimoOlhado = 0, msPassado = 0;
  const passados = [];
  const historico = new Map(); // tipo -> se foi visto nas últimas 3 fotos em que a IA procurou por ele
  const contas = new Set(); // faixas sendo completadas até o outro lado da rua
  const gps = criarGps(); // média das últimas leituras
  const vistos = new Map(); // tipo -> quando foi visto pela última vez e qual registro
  let fila = Promise.resolve(); // grava uma ocorrência de cada vez, para não duplicar

  const video = el('video', { muted: true, playsInline: true, autoplay: true, 'aria-label': 'Imagem da câmera' });
  const rua = el('h1', {}, 'Procurando sua localização…');
  const local = el('p', {}, 'Aguarde o sinal do GPS.');
  const quantos = el('b', {}, '0');
  const rotulo = el('strong', {}, 'problemas encontrados');
  const situacao = el('span', { class: 'suave' }, 'Preparando o reconhecimento…');
  const marcas = el('div', { class: 'marcas' });
  const erroCamera = el('div', { style: 'margin:16px', hidden: true });

  raiz.className = 'camera';
  raiz.append(video, marcas,
    el('div', { class: 'sobre' },
      el('div', { class: 'placa' }, el('div', {}, rua, local)),
      erroCamera,
      el('div', { class: 'painel' },
        el('div', { class: 'contagem' }, quantos, el('span', {}, rotulo, el('br'), situacao)),
        el('button', { type: 'button', class: 'ligacao', onclick: () => folhaDeCores() }, 'O que cada cor significa'),
        el('div', { class: 'dupla' },
          botao([icone('mais', 24, 2.6), 'Marcar'], { onclick: () => marcar() }, 'claro'),
          botao('Encerrar', { onclick: () => encerrar() })))));

  // ---------- tela ----------
  function atualizarContagem() {
    quantos.textContent = String(desta.length);
    rotulo.textContent = desta.length === 1 ? 'problema encontrado' : 'problemas encontrados';
  }

  function atualizarSituacao() {
    let texto;
    if (!stream) texto = 'Câmera desligada';
    else if (!iaPronta) texto = situacao.dataset.ia || 'Preparando o reconhecimento…';
    else if (!pos) texto = 'Esperando o GPS';
    else if (pos.precisao > PRECISAO_MAX) texto = 'Sinal de GPS fraco';
    else if (ultimoEm) {
      const min = Math.floor((Date.now() - ultimoEm) / 60000);
      texto = `Último: ${TIPOS[desta.at(-1).tipo].curto.toLowerCase()}, ${min < 1 ? 'agora' : `há ${min} min`}`;
    } else texto = 'Procurando problemas';
    if (leitura && stream && pos) texto += ` · leitura ${leitura} ms`;
    situacao.textContent = texto;
  }
  const relogio = setInterval(atualizarSituacao, 2000);

  function apagarMarcas() {
    marcas.replaceChildren();
    desenhos.forEach(URL.revokeObjectURL);
    desenhos = [];
  }

  /** Desenha o contorno ou a moldura de tudo o que foi visto sobre o vídeo (que é cortado para cobrir a tela). */
  function destacar(achados, quadro) {
    clearTimeout(sumir);
    apagarMarcas();
    const L = video.clientWidth, A = video.clientHeight;
    const esc = Math.max(L / quadro.width, A / quadro.height);
    const dx = (L - quadro.width * esc) / 2, dy = (A - quadro.height * esc) / 2;
    // a rua já é outra: o contorno cairia em cima do que não é o problema, então fica só o nome
    const mesma = achados.some((a) => CONTORNOS[a.tipo] && a.marca) && parecidas(quadro, video);
    let semLugar = 0; // só a cena foi reconhecida: as etiquetas ficam uma embaixo da outra, no meio
    marcas.replaceChildren(...achados.flatMap((a) => {
      const nome = TIPOS[a.tipo].visto || TIPOS[a.tipo].curto;
      if (!a.caixa || (CONTORNOS[a.tipo] && a.marca && !mesma)) {
        return [el('div', { class: 'etiqueta', style: `left:50%;top:calc(45% + ${44 * semLugar++}px);transform:translateX(-50%)` }, nome)];
      }
      if (CONTORNOS[a.tipo] && a.marca) { // o contorno colorido e um nome só, na mancha maior
        const url = URL.createObjectURL(a.marca), [x, y, w] = a.caixa;
        desenhos.push(url);
        return [el('img', { src: url, alt: '', style: `left:${dx}px;top:${dy}px;width:${quadro.width * esc}px;height:${quadro.height * esc}px` }),
          el('div', { class: 'etiqueta', style: `background:${CONTORNOS[a.tipo].cor};left:${Math.max(8, Math.min(L - 130, dx + (x + w / 2) * quadro.width * esc - 50))}px;top:${Math.max(8, Math.min(A - 44, dy + y * quadro.height * esc + 12))}px` }, nome)];
      }
      return [a.caixa, ...(a.outras || [])].flatMap(([x, y, w, h]) => {
        const esquerda = dx + x * quadro.width * esc, alto = dy + y * quadro.height * esc;
        return [
          el('div', { class: 'marco', style: `left:${esquerda}px;top:${alto}px;width:${w * quadro.width * esc}px;height:${h * quadro.height * esc}px` },
            el('i'), el('i'), el('i'), el('i')),
          el('div', { class: 'etiqueta', style: `left:${Math.max(8, Math.min(L - 130, esquerda))}px;top:${Math.max(8, alto - 44)}px` }, nome),
        ];
      });
    }));
    sumir = setTimeout(apagarMarcas, 1600);
  }

  // ---------- localização ----------
  async function mostrarEndereco(p) {
    try {
      const o = gps.onde() || p;
      let e = await buscarEndereco(o.lat, o.lon, o.precisao);
      if (!vivo || pos !== p && metros(pos.lat, pos.lon, p.lat, p.lon) > 30) return;
      if (!e) {
        rua.textContent = 'Fora da área coberta';
        local.textContent = 'Os endereços são só de João Pessoa. Você pode corrigir depois.';
        return;
      }
      const escrever = (x) => {
        rua.textContent = x.rua;
        local.textContent = `${x.bairro}\u00a0 CEP ${x.cep.slice(0, 5)}-${x.cep.slice(5)}`;
      };
      escrever(e);
      e = await acentuar(e);
      if (vivo && pontoEndereco === p) escrever(e);
    } catch (e) {
      console.warn(e);
      rua.textContent = 'Endereço indisponível';
      local.textContent = 'A base de endereços não carregou.';
    }
  }

  function aoLocalizar({ coords, timestamp }) {
    pos = { lat: coords.latitude, lon: coords.longitude, precisao: coords.accuracy, t: timestamp, vel: coords.speed };
    gps.guardar({ ...pos, rumo: coords.heading });
    if (!pontoEndereco || metros(pontoEndereco.lat, pontoEndereco.lon, pos.lat, pos.lon) > 10) {
      pontoEndereco = pos;
      mostrarEndereco(pos);
    }
    const ultimo = sessao.percurso.at(-1);
    if (pos.precisao <= PRECISAO_MAX && (!ultimo || metros(ultimo[1], ultimo[0], pos.lat, pos.lon) >= PASSO_PERCURSO)) {
      sessao.percurso.push([pos.lon, pos.lat]);
      if (Date.now() - salvoEm > 5000) { salvoEm = Date.now(); salvarSessao(sessao).catch(console.warn); }
    }
  }

  function erroGps(e) {
    if (e.code !== 1) return;
    rua.textContent = 'Sem acesso à localização';
    local.textContent = 'Permita a localização nas configurações do navegador.';
  }

  // ---------- câmera ----------
  async function ligarCamera() {
    erroCamera.hidden = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (!vivo) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream;
      video.muted = true;
      await video.play().catch(() => {});
    } catch (e) {
      stream = null;
      console.warn(e);
      erroCamera.replaceChildren(el('div', { class: 'cartao', style: 'padding:16px;display:flex;flex-direction:column;gap:12px' },
        el('p', { style: 'font-weight:600' }, e.name === 'NotAllowedError' ? 'O app não tem permissão para usar a câmera.' : 'Não foi possível abrir a câmera.'),
        el('p', { class: 'suave' }, location.protocol === 'https:' || location.hostname === 'localhost'
          ? 'Libere a câmera nas configurações do navegador e tente de novo.'
          : 'A câmera só funciona em endereço seguro (https).'),
        botao('Tentar de novo', { onclick: () => ligarCamera() })));
      erroCamera.hidden = false;
    }
    atualizarSituacao();
  }

  function quadroAtual() {
    if (!stream || video.readyState < 2 || !video.videoWidth) return null;
    const esc = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(video.videoWidth * esc); c.height = Math.round(video.videoHeight * esc);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return c;
  }

  async function manterTela() {
    try { trava = await navigator.wakeLock?.request('screen'); } catch (_) { /* economia de bateria pode negar */ }
  }

  async function aoVoltar() {
    if (document.hidden) return;
    manterTela();
    if (stream && stream.getVideoTracks()[0]?.readyState === 'ended') await ligarCamera();
    else video.play().catch(() => {});
  }
  document.addEventListener('visibilitychange', aoVoltar);

  // ---------- registro ----------
  function registrar(dadosDe) {
    fila = fila.then(() => gravar(dadosDe)).catch((e) => {
      console.error(e);
      avisar('Não foi possível salvar. O celular pode estar sem espaço.', 4000);
    });
    return fila;
  }

  async function gravar({ tipo, conf, caixa, outras = [], tinta = null, marca = null, detalhe = '', inteira = null, quadro, p, origem, quando = Date.now() }) {
    if (origem === 'ia') {
      const visto = vistos.get(tipo);
      const continuo = visto && quando - visto.quando < Math.max(FOLGA_CONTINUA, 3 * leitura)
        && metros(visto.o.lat, visto.o.lon, p.lat, p.lon) < RAIO_CONTINUO;
      const igual = continuo ? visto.o : [...anteriores, ...desta].find((o) => o.tipo === tipo && o.lat !== null
        && metros(o.lat, o.lon, p.lat, p.lon) < RAIO_REPETIDO);
      if (igual) {
        vistos.set(tipo, { quando, o: igual });
        // mesma ocorrência vista melhor: troca só a foto
        if (desta.includes(igual) && igual.origem === 'ia' && conf > igual.conf + 0.1) {
          Object.assign(igual, { conf, caixa, outras, tinta, marca, foto: await canvasParaBlob(await borrarRostos(quadro), 0.75) });
          await salvarOcorrencia(igual);
          completar(igual, inteira);
        }
        return;
      }
    }
    const conferir = origem === 'ia' && tipo === 'lombada'; // falta a pessoa dizer se a pintura está apagada
    let endereco = null;
    if (p) endereco = await buscarEndereco(p.lat, p.lon, p.precisao).catch(() => null);
    const o = {
      id: crypto.randomUUID(), sessao: sessao.id, tipo, conf, caixa, outras, tinta, marca, origem, t: quando,
      tipoIA: origem === 'ia' ? tipo : null,
      lat: p?.lat ?? null, lon: p?.lon ?? null, precisao: p?.precisao ?? null, rumo: p?.rumo ?? null,
      endereco, foto: await canvasParaBlob(await borrarRostos(quadro), 0.75), obs: detalhe, incluir: !conferir,
      pintura: conferir ? 'conferir' : '',
    };
    await salvarSessao(sessao);
    await salvarOcorrencia(o);
    desta.push(o);
    completar(o, inteira);
    if (origem === 'ia') vistos.set(tipo, { quando: o.t, o });
    ultimoEm = o.t;
    if (vivo) {
      atualizarContagem();
      atualizarSituacao();
      navigator.vibrate?.(80);
      const antigo = p && deOutrosDias.some((x) => x.tipo === tipo && metros(x.lat, x.lon, p.lat, p.lon) < RAIO_REPETIDO);
      avisar(conferir ? 'Lombada vista: confira a pintura na revisão' : `${TIPOS[tipo].curto} ${antigo ? 'já mapeado antes' : 'registrado'}`);
    }
    // o nome com acento depende da internet: completa depois, sem segurar o registro
    if (endereco) {
      acentuar(endereco).then((x) => { o.endereco = x; return salvarOcorrencia(o); }).catch(console.warn);
    }
  }

  /** Leva a medição da faixa já gravada até o outro lado da rua, sem segurar a câmera. */
  function completar(o, inteira) {
    if (!inteira) return;
    const { foto } = o;
    const conta = completarFaixa(inteira).then((r) => {
      if (!r || o.foto !== foto) return null; // vale a medição comum, ou a foto já foi trocada por outra melhor
      Object.assign(o, r);
      return salvarOcorrencia(o);
    }).catch(console.warn).finally(() => contas.delete(conta));
    contas.add(conta);
  }

  /** A faixa parece boa, mas pode ter listras que sumiram do outro lado da rua: confere à parte. */
  async function conferirFaixa(inteira, quadro, p) {
    if (contando || Date.now() - contouEm < ENTRE_FAIXAS) return;
    contando = true;
    try {
      const r = await completarFaixa(inteira);
      if (vivo && r?.tinta.faltam >= SUMIDAS) await registrar({ tipo: 'faixa', conf: inteira.conf, ...r, quadro, p, origem: 'ia' });
    } finally { contando = false; contouEm = Date.now(); }
  }

  function marcar() {
    if (folhaAberta) return;
    const quadro = quadroAtual(); // congela a cena no instante do toque
    if (!quadro) { avisar('A câmera ainda não está pronta.'); return; }
    const p = pos && gps.onde();
    folhaAberta = folha(
      el('form', { method: 'dialog' },
        el('h2', {}, 'O que você viu?'),
        el('div', { class: 'grade-tipos' }, MARCAVEIS.map((tipo) => el('button', {
          type: 'button',
          onclick: () => { folhaAberta.close(); registrar({ tipo, conf: 1, caixa: null, quadro, p, origem: 'manual' }); },
        }, TIPOS[tipo].curto))),
        el('button', { class: 'botao texto' }, 'Cancelar')));
    folhaAberta.addEventListener('close', () => { folhaAberta = null; });
  }

  // ---------- análise ----------
  async function analisarQuadro() {
    const quadro = quadroAtual();
    if (!quadro) return;
    const p = gps.onde(); // onde a foto foi tirada
    const t = Date.now(), vel = pos.vel ?? null;
    ultimoOlhado = t;
    const guarda = setInterval(guardarPassado, INTERVALO);
    try {
      const r = await analisar(quadro, { parado: vel !== null && vel < PARADO, andando: vel >= ANDANDO });
      if (!vivo) return;
      leitura = r.ms;
      sessao.leituras.push({ t, ms: r.ms, vel, modelos: r.modelos, achados: r.achados.map((a) => a.tipo) });
      receber(r, quadro, p, t);
      const fila = passados.splice(0); // os que chegarem agora ficam para a próxima vez
      const cabem = Math.min(fila.length, Math.max(1, Math.floor(PARTE_DA_LEITURA * leitura / (msPassado || leitura / 3))));
      for (let i = 0; i < cabem; i++) {
        const q = fila[Math.floor((i + 0.5) * fila.length / cabem)], inicio = performance.now(); // espalhados pelo trecho
        const s = await analisar(q.quadro, { soFaixa: true });
        if (!vivo) return;
        const ms = performance.now() - inicio;
        msPassado = msPassado ? (msPassado + ms) / 2 : ms;
        receber(s, q.quadro, q.p, q.t);
      }
    } finally { clearInterval(guarda); }
  }

  /** Guarda o que a câmera vê enquanto a IA olha outra foto, se o carro andou o bastante desde o último quadro. Cheia a fila, sai o mais antigo. */
  function guardarPassado() {
    const t = Date.now();
    if (!(pos?.vel >= ANDANDO) || ((t - ultimoOlhado) / 1000) * pos.vel < METROS_ENTRE_QUADROS) return;
    const quadro = quadroAtual();
    if (!quadro) return;
    ultimoOlhado = t;
    if (passados.length === QUADROS_GUARDADOS) passados.shift();
    passados.push({ quadro, p: gps.onde(), t });
  }

  /** Mostra o que a IA viu num quadro e registra o que já dá para acreditar. */
  function receber({ achados, olhados, inteira }, quadro, p, t) {
    const tipos = achados.map((a) => a.tipo);
    // a cena só olha uma foto em cada três: o que ela vê é contado à parte
    const chave = (a) => (a.daCena ? `cena:${a.tipo}` : a.tipo), chaves = achados.map(chave);
    for (const c of new Set([...olhados, ...chaves])) historico.set(c, [...(historico.get(c) || []), chaves.includes(c)].slice(-3));
    if (achados.length) destacar(achados, quadro);
    for (const a of achados) {
      // faixa com desgaste no limite também espera a segunda foto: a sombra de uma só pode enganar a medição
      const certa = a.conf >= (SUJEIRA.includes(chave(a)) ? CONF_SUJEIRA : CONF_DIRETA) || (a.tinta?.listras >= LISTRAS_CERTAS && pos?.vel >= ANDANDO);
      const basta = certa && (!a.tinta || evidente(a.tinta));
      if (basta || historico.get(chave(a)).filter(Boolean).length >= 2) {
        // sem esperar: borrar e gravar não seguram a próxima leitura
        registrar({ ...a, inteira: a.tipo === 'faixa' ? inteira : null, quadro, p, origem: 'ia', quando: t });
      }
    }
    if (inteira && !tipos.includes('faixa')) conferirFaixa(inteira, quadro, p).catch(console.warn);
  }

  async function laco() {
    while (vivo) {
      const inicio = performance.now();
      if (iaPronta && !document.hidden && !folhaAberta && pos
        && pos.precisao <= PRECISAO_MAX && Date.now() - pos.t < IDADE_MAX) {
        try { await analisarQuadro(); } catch (e) { console.warn(e); await espera(2000); }
      }
      await espera(Math.max(60, INTERVALO - (performance.now() - inicio)));
    }
  }

  // ---------- fim ----------
  let desligado = false;
  async function desligar() {
    if (desligado) return;
    desligado = true;
    vivo = false;
    clearInterval(relogio);
    clearTimeout(sumir);
    apagarMarcas();
    document.removeEventListener('visibilitychange', aoVoltar);
    stream?.getTracks().forEach((t) => t.stop());
    if (relogioGps !== null) navigator.geolocation.clearWatch(relogioGps);
    trava?.release().catch(() => {});
    await fila;
    await Promise.all(contas);
    sessao.fim = Date.now();
    if (desta.length) await salvarSessao(sessao);
    else await apagarSessao(sessao.id);
  }

  async function encerrar() {
    await desligar().catch(console.warn);
    if (!desta.length) {
      ir('#/');
      avisar('Nenhum problema registrado.');
      return;
    }
    const bairros = [...agrupar(desta, bairroDe).keys()];
    ir(bairros.length === 1 && !anteriores.length
      ? `#/revisao/${hoje}/${encodeURIComponent(bairros[0])}`
      : `#/resumo/${hoje}`);
    avisar(`${plural(desta.length, 'problema registrado', 'problemas registrados')}.`);
  }

  // ---------- início ----------
  carregarIA().then(() => { iaPronta = true; atualizarSituacao(); })
    .catch((e) => { console.warn(e); situacao.dataset.ia = 'Sem reconhecimento: use Marcar'; atualizarSituacao(); });
  if (navigator.geolocation) {
    relogioGps = navigator.geolocation.watchPosition(aoLocalizar, erroGps, { enableHighAccuracy: true, maximumAge: 1000 });
  } else {
    rua.textContent = 'Sem GPS';
    local.textContent = 'Este aparelho não informa a localização.';
  }
  manterTela();
  ligarCamera();
  laco();

  return () => { desligar().catch(console.warn); };
}
