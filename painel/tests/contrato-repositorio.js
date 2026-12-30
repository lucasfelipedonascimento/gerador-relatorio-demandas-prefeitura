/** O que todo armazenamento precisa cumprir. Rode também contra o banco real quando existir. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

export function testarContratoDoRepositorio(nome, criarColecaoVazia) {
  describe(`contrato do repositório: ${nome}`, () => {
    test('salva, obtém, lista e exclui', async () => {
      const colecao = await criarColecaoVazia();
      await colecao.salvar({ id: 'a', nome: 'primeiro' });
      await colecao.salvar({ id: 'a', nome: 'alterado' });
      assert.deepEqual(await colecao.obter('a'), { id: 'a', nome: 'alterado' });
      assert.equal((await colecao.listar()).length, 1);
      assert.equal(await colecao.excluir('a'), true);
      assert.equal(await colecao.obter('a'), null);
    });

    test('quem lê não altera o que está guardado', async () => {
      const colecao = await criarColecaoVazia();
      await colecao.salvar({ id: 'a', historico: [] });
      (await colecao.obter('a')).historico.push('fora');
      assert.deepEqual((await colecao.obter('a')).historico, []);
    });

    test('recusa item sem id e gera ids diferentes', async () => {
      const colecao = await criarColecaoVazia();
      await assert.rejects(() => colecao.salvar({ nome: 'sem id' }));
      assert.notEqual(await colecao.novoId(), await colecao.novoId());
    });
  });
}
