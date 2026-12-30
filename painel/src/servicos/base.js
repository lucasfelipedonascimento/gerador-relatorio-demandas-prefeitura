export async function buscarObrigatorio(colecao, id) {
  const item = await colecao.obter(id);
  if (!item) throw new Error('Registro não encontrado.');
  return item;
}
