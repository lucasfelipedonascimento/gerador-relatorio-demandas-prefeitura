import { test } from 'node:test';
import assert from 'node:assert/strict';
import tela from '../src/ui/telas/equipe/index.js';
import { novoContexto } from './apoio.js';

const desenhar = async (ctx, ...partes) => String(tela.desenhar(await tela.carregar(ctx, partes)));

test('a parada escolhida mostra o botão certo para cada situação', async () => {
  const ctx = novoContexto();
  const [primeira] = await ctx.equipe.paradas('asf2');
  assert.match(await desenhar(ctx, 'asf2', primeira.id), /data-acao="iniciar"/);
  await tela.acoes.iniciar(ctx, { id: primeira.id });
  assert.match(await desenhar(ctx, 'asf2', primeira.id), /data-acao="concluir"/);
});

test('equipe sem serviço vê que está tudo em dia', async () => {
  assert.match(await desenhar(novoContexto(), 'nao-existe'), /Tudo em dia/);
});
