/** Mapeamentos guardados no próprio aparelho (IndexedDB). Nada é enviado a servidores. */
let conexao = null;

function abrir() {
  conexao ??= new Promise((ok, falha) => {
    const r = indexedDB.open('rua-em-dia', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('sessoes', { keyPath: 'id' });
      r.result.createObjectStore('ocorrencias', { keyPath: 'id' }).createIndex('sessao', 'sessao');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { conexao = null; falha(r.error); };
  });
  return conexao;
}

async function executar(lojas, modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const t = db.transaction(lojas, modo);
    const pedido = fn(t);
    t.oncomplete = () => ok(pedido?.result);
    t.onerror = t.onabort = () => falha(t.error);
  });
}

export const salvarSessao = (s) => executar('sessoes', 'readwrite', (t) => t.objectStore('sessoes').put(s));
export const lerSessao = (id) => executar('sessoes', 'readonly', (t) => t.objectStore('sessoes').get(id));
export const listarSessoes = async () =>
  (await executar('sessoes', 'readonly', (t) => t.objectStore('sessoes').getAll())).sort((a, b) => b.inicio - a.inicio);
// `mais` é montada na tela: cada foto continua sendo um registro
export const salvarOcorrencia = ({ mais, ...o }) => executar('ocorrencias', 'readwrite', (t) => t.objectStore('ocorrencias').put(o));
export const apagarOcorrencia = (id) => executar('ocorrencias', 'readwrite', (t) => t.objectStore('ocorrencias').delete(id));
export const listarOcorrencias = async (sessao) =>
  (await executar('ocorrencias', 'readonly', (t) => t.objectStore('ocorrencias').index('sessao').getAll(sessao))).sort((a, b) => a.t - b.t);

export const listarTodasOcorrencias = async () =>
  (await executar('ocorrencias', 'readonly', (t) => t.objectStore('ocorrencias').getAll())).sort((a, b) => a.t - b.t);

export const apagarSessao = (id) => executar(['sessoes', 'ocorrencias'], 'readwrite', (t) => {
  t.objectStore('sessoes').delete(id);
  const c = t.objectStore('ocorrencias').index('sessao').openKeyCursor(id);
  c.onsuccess = () => {
    if (!c.result) return;
    t.objectStore('ocorrencias').delete(c.result.primaryKey); c.result.continue();
  };
});
