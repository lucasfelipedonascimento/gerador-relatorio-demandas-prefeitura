import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TELAS, lerEndereco } from '../src/ui/rotas.js';
import { MENU } from '../src/ui/menu.js';
import { html } from '../src/ui/html.js';
import { novoContexto, BURACO } from './apoio.js';

const PARTES = { detalhe: [BURACO], empresa: ['emp-a'] };

async function desenhar(ctx, nome, partes = PARTES[nome] ?? []) {
  return String(TELAS[nome].desenhar(await TELAS[nome].carregar(ctx, partes, {})));
}

test('todas as telas são desenhadas, sem valores quebrados', async () => {
  const ctx = novoContexto();
  for (const nome of Object.keys(TELAS)) {
    const saida = await desenhar(ctx, nome);
    assert.ok(saida.length > 200, nome);
    assert.doesNotMatch(saida, /undefined|NaN|\[object/, nome);
  }
});

test('todo botão e formulário desenhado tem uma ação na tela', async () => {
  const ctx = novoContexto();
  for (const [nome, tela] of Object.entries(TELAS)) {
    for (const [, acao] of (await desenhar(ctx, nome)).matchAll(/data-acao="([^"]+)"/g)) {
      assert.equal(typeof tela.acoes?.[acao], 'function', `${nome}: ${acao}`);
    }
  }
});

test('o menu só aponta para telas que existem', () => {
  for (const [rota] of MENU) assert.ok(TELAS[rota], rota);
});

test('texto digitado nunca vira HTML', async () => {
  const ctx = novoContexto();
  await ctx.cidadao.registrar({ tipo: 'buraco', rua: '<img src=x onerror=alert(1)>', bairro: 'Torre', lat: -7.1, lon: -34.8 });
  assert.doesNotMatch(await desenhar(ctx, 'cidadao', ['solicitacoes']), /<img src=x/);
  assert.equal(String(html`${'"'}`), '&quot;');
});

test('endereço desconhecido cai na visão geral', () => {
  assert.equal(lerEndereco('#/nada').nome, 'visao');
  assert.deepEqual(lerEndereco('#/detalhe/RD-1/recusar').partes, ['RD-1', 'recusar']);
});
