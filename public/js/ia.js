import { controlado } from '/js/offline.js';

let worker = null, pronta = null, seq = 0;
const pendentes = new Map(), ouvintes = new Set();

function pedir(msg, transferir = []) {
  return new Promise((ok, falha) => {
    const id = ++seq; pendentes.set(id, { ok, falha }); worker.postMessage({ ...msg, id }, transferir);
  });
}

/** Baixa e prepara os modelos (uma vez só). aoAvancar recebe de 0 a 1. */
export function carregarIA(aoAvancar) {
  if (aoAvancar) ouvintes.add(aoAvancar);
  pronta ??= controlado.then(() => {
    worker = new Worker('/js/ia-worker.js', { type: 'module' });
    worker.onmessage = ({ data: d }) => {
      if (d.progresso !== undefined) { ouvintes.forEach((f) => f(d.progresso)); return; }
      const p = pendentes.get(d.id); pendentes.delete(d.id);
      if (d.erro) p?.falha(new Error(d.erro)); else p?.ok(d.ok);
    };
    worker.onerror = (e) => { pendentes.forEach((p) => p.falha(new Error(e.message || 'Falha na IA'))); pendentes.clear(); };
    return pedir({ acao: 'carregar' });
  }).catch((e) => { worker?.terminate(); pronta = null; throw e; });
  return pronta.finally(() => ouvintes.delete(aoAvancar));
}

export async function analisar(canvas) {
  const imagem = await createImageBitmap(canvas);
  return pedir({ acao: 'analisar', imagem }, [imagem]);
}
