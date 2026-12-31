/** Mapeando: a câmera olha a rua, a IA procura problemas e o GPS dá o endereço. */
import { TIPOS, canvasParaBlob, el, metros, plural, textoEndereco } from '/js/util.js';
import { avisar, botao, folha, icone, ir, voltar } from '/js/ui.js';
import { apagarSessao, listarTodasOcorrencias, salvarOcorrencia, salvarSessao } from '/js/banco.js';
import { acentuar, buscarEndereco } from '/js/enderecos.js';
import { criarGps } from '/js/posicao.js';
import { analisar, borrarRostos, carregarIA } from '/js/ia.js';
import { agrupar, bairroDe, diaDe } from '/js/ocorrencias.js';

const INTERVALO = 700; // ms entre análises
const CONF_DIRETA = 0.65; // acima disso basta um quadro; abaixo, 2 dos últimos 3
const RAIO_REPETIDO = 20; // m: o mesmo tipo de problema nesse raio é o mesmo problema
// visto sem interrupção enquanto o carro anda também é o mesmo problema
const FOLGA_CONTINUA = 5000; // ms sem ver até considerar que passou
const RAIO_CONTINUO = 60; // m
const PRECISAO_MAX = 60; // m: GPS pior que isso não registra sozinho
const IDADE_MAX = 60000; // ms: posição velha demais não vale
const PASSO_PERCURSO = 8; // m entre pontos do caminho
const MARCAVEIS = ['buraco', 'rachadura', 'lixo', 'entulho', 'mato', 'bueiro', 'iluminacao', 'faixa', 'lombada', 'semaforo', 'sinalizacao', 'pichacao', 'placa', 'calcamento', 'calcada', 'poda', 'alagamento', 'esgoto'];

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function captura(raiz) {
  const sessao = { id: crypto.randomUUID(), inicio: Date.now(), fim: null, percurso: [] };
  const hoje = diaDe(sessao.inicio);
  const todas = await listarTodasOcorrencias().catch(() => []);
  const anteriores = todas.filter((o) => diaDe(o.t) === hoje);
  const deOutrosDias = todas.filter((o) => diaDe(o.t) !== hoje && o.incluir && !o.resolvido && o.lat !== null);
  const desta = [];

  let vivo = true, stream = null, relogioGps = null, trava = null, iaPronta = false;
  let pos = null, pontoEndereco = null, salvoEm = 0, ultimoEm = 0, folhaAberta = null, sumir = 0;
  const historico = [];
  const gps = criarGps(); // média das últimas leituras
  const vistos = new Map(); // tipo -> quando foi visto pela última vez e qual registro
  let fila = Promise.resolve(); // grava uma ocorrência de cada vez, para não duplicar

  const video = el('video', { muted: true, playsInline: true, autoplay: true, 'aria-label': 'Imagem da câmera' });
  const rua = el('h1', {}, 'Procurando sua localização…');
  const local = el('p', {}, 'Aguarde o sinal do GPS.');
  const quantos = el('b', {}, '0');
  const rotulo = el('strong', {}, 'problemas encontrados');
  const situacao = el('span', { class: 'suave' }, 'Preparando o reconhecimento…');
  const marco = el('div', { class: 'marco', hidden: true }, el('i'), el('i'), el('i'), el('i'));
  const etiqueta = el('div', { class: 'etiqueta', hidden: true });
  const erroCamera = el('div', { style: 'margin:16px', hidden: true });

  raiz.className = 'camera';
  raiz.append(video, marco, etiqueta,
    el('div', { class: 'sobre' },
      el('div', { class: 'placa' }, el('div', {}, rua, local)),
      erroCamera,
      el('div', { class: 'painel' },
        el('div', { class: 'contagem' }, quantos, el('span', {}, rotulo, el('br'), situacao)),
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
      texto = min < 1 ? 'O último foi agora' : `O último foi há ${min} min`;
    } else texto = 'Procurando problemas';
    situacao.textContent = texto;
  }
  const relogio = setInterval(atualizarSituacao, 2000);

  /** Desenha a moldura sobre o vídeo (que é cortado para cobrir a tela). */
  function destacar(achado, quadro) {
    clearTimeout(sumir);
    const L = video.clientWidth, A = video.clientHeight;
    etiqueta.textContent = TIPOS[achado.tipo].visto || TIPOS[achado.tipo].curto;
    etiqueta.hidden = false;
    if (achado.caixa) {
      const esc = Math.max(L / quadro.width, A / quadro.height);
      const dx = (L - quadro.width * esc) / 2, dy = (A - quadro.height * esc) / 2;
      const [x, y, w, h] = achado.caixa;
      const esquerda = dx + x * quadro.width * esc, alto = dy + y * quadro.height * esc;
      Object.assign(marco.style, { left: `${esquerda}px`, top: `${alto}px`, width: `${w * quadro.width * esc}px`, height: `${h * quadro.height * esc}px` });
      Object.assign(etiqueta.style, { left: `${Math.max(8, Math.min(L - 130, esquerda))}px`, top: `${Math.max(8, alto - 44)}px`, transform: '' });
      marco.hidden = false;
    } else {
      marco.hidden = true;
      Object.assign(etiqueta.style, { left: '50%', top: '45%', transform: 'translateX(-50%)' });
    }
    sumir = setTimeout(() => { marco.hidden = true; etiqueta.hidden = true; }, 1600);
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
    pos = { lat: coords.latitude, lon: coords.longitude, precisao: coords.accuracy, t: timestamp };
    gps.guardar({ ...pos, vel: coords.speed, rumo: coords.heading });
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

  async function gravar({ tipo, conf, caixa, quadro, p, origem }) {
    if (origem === 'ia') {
      const visto = vistos.get(tipo);
      const continuo = visto && Date.now() - visto.quando < FOLGA_CONTINUA
        && metros(visto.o.lat, visto.o.lon, p.lat, p.lon) < RAIO_CONTINUO;
      const igual = continuo ? visto.o : [...anteriores, ...desta].find((o) => o.tipo === tipo && o.lat !== null
        && metros(o.lat, o.lon, p.lat, p.lon) < RAIO_REPETIDO);
      if (igual) {
        vistos.set(tipo, { quando: Date.now(), o: igual });
        // mesma ocorrência vista melhor: troca só a foto
        if (desta.includes(igual) && igual.origem === 'ia' && conf > igual.conf + 0.1) {
          Object.assign(igual, { conf, caixa, foto: await canvasParaBlob(await borrarRostos(quadro), 0.75) });
          await salvarOcorrencia(igual);
        }
        return;
      }
    }
    const conferir = origem === 'ia' && tipo === 'lombada'; // falta a pessoa dizer se a pintura está apagada
    let endereco = null;
    if (p) endereco = await buscarEndereco(p.lat, p.lon, p.precisao).catch(() => null);
    const o = {
      id: crypto.randomUUID(), sessao: sessao.id, tipo, conf, caixa, origem, t: Date.now(),
      tipoIA: origem === 'ia' ? tipo : null,
      lat: p?.lat ?? null, lon: p?.lon ?? null, precisao: p?.precisao ?? null,
      endereco, foto: await canvasParaBlob(await borrarRostos(quadro), 0.75), obs: '', incluir: !conferir,
      pintura: conferir ? 'conferir' : '',
    };
    await salvarSessao(sessao);
    await salvarOcorrencia(o);
    desta.push(o);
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
    const { achados } = await analisar(quadro);
    if (!vivo) return;
    historico.push(achados.map((a) => a.tipo));
    if (historico.length > 3) historico.shift();
    for (const a of achados) {
      destacar(a, quadro);
      if (a.conf >= CONF_DIRETA || historico.filter((h) => h.includes(a.tipo)).length >= 2) {
        await registrar({ ...a, quadro, p, origem: 'ia' });
      }
    }
  }

  async function laco() {
    while (vivo) {
      const inicio = performance.now();
      if (iaPronta && !document.hidden && !folhaAberta && pos
        && pos.precisao <= PRECISAO_MAX && Date.now() - pos.t < IDADE_MAX) {
        try { await analisarQuadro(); } catch (e) { console.warn(e); await espera(2000); }
      }
      await espera(Math.max(100, INTERVALO - (performance.now() - inicio)));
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
    document.removeEventListener('visibilitychange', aoVoltar);
    stream?.getTracks().forEach((t) => t.stop());
    if (relogioGps !== null) navigator.geolocation.clearWatch(relogioGps);
    trava?.release().catch(() => {});
    await fila;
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
