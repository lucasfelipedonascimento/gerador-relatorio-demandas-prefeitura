import { controlado } from '/js/offline.js';
import { pixelar } from '/js/util.js';

let worker = null, pronta = null, seq = 0;
const pendentes = new Map(), ouvintes = new Set();

function pedir(msg, transferir = []) {
  return new Promise((ok, falha) => {
    const id = ++seq; pendentes.set(id, { ok, falha }); worker.postMessage({ ...msg, id }, transferir);
  });
}

function ligar() {
  if (worker) return;
  worker = new Worker('/js/ia-worker.js', { type: 'module' });
  worker.onmessage = ({ data: d }) => {
    if (d.progresso !== undefined) { ouvintes.forEach((f) => f(d.progresso)); return; }
    const p = pendentes.get(d.id); pendentes.delete(d.id);
    if (d.erro) p?.falha(new Error(d.erro)); else p?.ok(d.ok);
  };
  worker.onerror = (e) => {
    pendentes.forEach((p) => p.falha(new Error(e.message || 'Falha na IA'))); pendentes.clear();
    worker.terminate(); worker = null; pronta = null;
  };
}

/** Baixa e prepara os modelos (uma vez só). aoAvancar recebe de 0 a 1. */
export function carregarIA(aoAvancar) {
  if (aoAvancar) ouvintes.add(aoAvancar);
  pronta ??= controlado.then(() => { ligar(); return pedir({ acao: 'carregar' }); })
    .catch((e) => { pronta = null; throw e; });
  return pronta.finally(() => ouvintes.delete(aoAvancar));
}

/** parado: com o celular parado dá para olhar mais coisas em cada foto. andando: de carro. soFaixa: só a faixa de pedestre. */
export async function analisar(canvas, { parado = false, andando = false, soFaixa = false } = {}) {
  const imagem = await createImageBitmap(canvas);
  return pedir({ acao: 'analisar', imagem, parado, andando, soFaixa }, [imagem]);
}

let daFaixa = null, seqFaixa = 0, doBorrao = null, seqBorrao = 0;
const borroes = new Map();
/** Rostos e placas de veículos, em um worker à parte: registrar um problema não para a leitura da rua. */
function acharParaBorrar(imagem) {
  if (!doBorrao) {
    doBorrao = new Worker('/js/ia-worker.js', { type: 'module', name: 'borrar' });
    doBorrao.onmessage = ({ data: d }) => { const p = borroes.get(d.id); borroes.delete(d.id); if (d.erro) p?.falha(new Error(d.erro)); else p?.ok(d.ok); };
    doBorrao.onerror = (e) => { borroes.forEach((p) => p.falha(new Error(e.message || 'Falha ao borrar'))); borroes.clear(); doBorrao.terminate(); doBorrao = null; };
  }
  return new Promise((ok, falha) => { const id = ++seqBorrao; borroes.set(id, { ok, falha }); doBorrao.postMessage({ acao: 'rostos', id, imagem }, [imagem]); });
}

const faixas = new Map();
/** A faixa até o outro lado da rua, a partir de `inteira` da análise: { tinta, caixa, marca }, ou nulo se vale a medição que já veio. */
export async function completarFaixa(entrada) {
  if (!daFaixa) {
    daFaixa = new Worker('/js/faixa-worker.js', { type: 'module' });
    daFaixa.onmessage = ({ data: d }) => { if (d.erro) console.warn(d.erro); faixas.get(d.id)?.(d.ok || null); faixas.delete(d.id); };
    daFaixa.onerror = (e) => { console.warn(e.message); faixas.forEach((ok) => ok(null)); faixas.clear(); daFaixa.terminate(); daFaixa = null; };
  }
  return new Promise((ok) => { const id = ++seqFaixa; faixas.set(id, ok); daFaixa.postMessage({ id, entrada }, [entrada.claro.buffer]); });
}

/** Pixela os rostos no próprio canvas. Se falhar, lança: nenhuma foto é guardada sem passar por aqui. */
export async function borrarRostos(canvas) {
  await controlado;
  const caixas = await acharParaBorrar(await createImageBitmap(canvas));
  return pixelar(canvas, caixas, 0.15);
}
