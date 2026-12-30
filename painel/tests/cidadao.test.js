import { test } from 'node:test';
import assert from 'node:assert/strict';
import tela, { PAGINAS } from '../src/ui/telas/cidadao/index.js';
import { novoContexto } from './apoio.js';

const desenhar = async (ctx, ...partes) => String(tela.desenhar(await tela.carregar(ctx, partes)));
const minhas = async (ctx) => (await ctx.repositorios.solicitacoes.listar()).filter((s) => s.minha);

test('todas as páginas do app são desenhadas e só usam ações que existem', async () => {
  const ctx = novoContexto();
  const [primeira] = await minhas(ctx);
  for (const pagina of Object.keys(PAGINAS)) {
    const saida = await desenhar(ctx, pagina, primeira.id);
    assert.doesNotMatch(saida, /undefined|NaN|\[object/, pagina);
    for (const [, acao] of saida.matchAll(/data-acao="([^"]+)"/g)) assert.equal(typeof tela.acoes[acao], 'function', `${pagina}: ${acao}`);
  }
});

test('o mapeamento envia só os problemas marcados', async () => {
  const ctx = novoContexto();
  const antes = (await minhas(ctx)).length;
  await tela.acoes.enviarMapeamento(ctx, { a: 'on', c: 'on' });
  assert.equal((await minhas(ctx)).length, antes + 2);
  await assert.rejects(tela.acoes.enviarMapeamento(ctx, {}), /Marque/);
});

test('o formulário guarda a descrição e quem pediu', async () => {
  const ctx = novoContexto();
  const { ir } = await tela.acoes.enviar(ctx, { tipo: 'buraco', rua: 'Rua A, 1', bairro: 'Torre', nome: 'Pessoa Exemplo', descricao: ' Fundo ' });
  const nova = await ctx.repositorios.solicitacoes.obter(ir.split('/').pop());
  assert.equal(nova.descricao, 'Fundo');
  assert.equal(nova.solicitante.nome, 'Pessoa Exemplo');
});
