import { test } from 'node:test';
import assert from 'node:assert/strict';
import tela from '../src/ui/telas/mapa-publico/index.js';
import { novoContexto } from './apoio.js';

const carregar = (ctx, ...partes) => tela.carregar(ctx, partes);

test('o filtro mostra só o grupo pedido, e só do bairro', async () => {
  const { visiveis } = await carregar(novoContexto(), 'Torre', 'resolvidas');
  assert.ok(visiveis.length > 0);
  assert.ok(visiveis.every((s) => s.bairro === 'Torre' && s.situacao === 'concluida'));
});

test('o problema escolhido no mapa vai para o começo da lista', async () => {
  const ctx = novoContexto();
  const { visiveis } = await carregar(ctx, 'Torre');
  const ultimo = visiveis.at(-1);
  const { destacadas } = await carregar(ctx, 'Torre', 'todas', ultimo.id);
  assert.equal(destacadas[0].id, ultimo.id);
});

test('o mapa não mostra quem registrou nem o que escreveu', async () => {
  const ctx = novoContexto();
  const nova = await ctx.cidadao.registrar({ tipo: 'buraco', rua: 'Rua Nova', bairro: 'Torre', lat: -7.12, lon: -34.86, descricao: 'segredo', solicitante: { nome: 'Pessoa Exemplo' } });
  const saida = String(tela.desenhar(await carregar(ctx, 'Torre', 'todas', nova.id)));
  assert.match(saida, /Rua Nova/);
  assert.doesNotMatch(saida, /segredo|Pessoa Exemplo|NaN|undefined/);
});
