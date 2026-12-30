/**
 * Repositório em memória. Um banco real precisa oferecer os mesmos métodos, todos assíncronos,
 * e passar em tests/contrato-repositorio.js.
 */
export function criarColecaoEmMemoria(itens = [], { prefixo = 'id', inicio = 1 } = {}) {
  const tabela = new Map(itens.map((item) => [item.id, structuredClone(item)]));
  let sequencia = inicio;

  return {
    async listar() {
      return [...tabela.values()].map((item) => structuredClone(item));
    },
    async obter(id) {
      return tabela.has(id) ? structuredClone(tabela.get(id)) : null;
    },
    async salvar(item) {
      if (!item.id) throw new Error('Item sem id.');
      tabela.set(item.id, structuredClone(item));
      return structuredClone(item);
    },
    async excluir(id) {
      return tabela.delete(id);
    },
    async novoId() {
      let id;
      do id = `${prefixo}-${String(sequencia++).padStart(5, '0')}`;
      while (tabela.has(id));
      return id;
    },
  };
}
