import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoContexto, BURACO } from './apoio.js';

const PONTO = { lat: -7.14, lon: -34.84 };

test('do cidadão à conclusão confirmada', async () => {
  const ctx = novoContexto();
  const nova = await ctx.cidadao.registrar({ tipo: 'buraco', rua: 'Rua Nova, 1', bairro: 'Torre', ...PONTO });
  assert.equal(nova.situacao, 'recebida');

  await ctx.triagem.aceitar(nova.id);
  await ctx.agenda.agendar(nova.id, { equipeId: 'asf2', data: '2027-01-06' });
  assert.ok((await ctx.equipe.paradas('asf2')).some((s) => s.id === nova.id));

  await ctx.equipe.iniciar(nova.id);
  const feita = await ctx.equipe.concluir(nova.id, { foto: 'data:x', precisao: 5, ...PONTO });
  assert.equal(feita.garantiaAte, '2027-06-29');

  const confirmada = await ctx.cidadao.confirmarConclusao(nova.id);
  assert.equal(confirmada.confirmada, true);
  assert.equal(confirmada.historico.length, 6);
});

test('registro repetido no mesmo ponto soma em vez de duplicar', async () => {
  const ctx = novoContexto();
  const dados = { tipo: 'lixo', rua: 'Rua Nova, 1', bairro: 'Torre', ...PONTO };
  const primeira = await ctx.cidadao.registrar(dados);
  const segunda = await ctx.cidadao.registrar(dados);
  assert.equal(segunda.id, primeira.id);
  assert.equal(segunda.registros, 2);
});

test('não aceita problema de outro órgão; recusa exige motivo', async () => {
  const ctx = novoContexto();
  await assert.rejects(() => ctx.triagem.aceitar('RD-2026-01436'), /Cagepa/);
  await assert.rejects(() => ctx.triagem.recusar('RD-2026-01436', { destino: 'Cagepa', motivo: ' ' }));
  const recusada = await ctx.triagem.recusar('RD-2026-01436', { destino: 'Cagepa', motivo: 'Rede de água' });
  assert.equal(recusada.situacao, 'naoSeraFeita');
});

test('unir soma os registros no chamado principal', async () => {
  const ctx = novoContexto();
  const somada = await ctx.triagem.unir('RD-2026-01438', BURACO);
  assert.equal(somada.registros, 18);
  assert.ok(!(await ctx.triagem.caixaDeEntrada()).some((s) => s.id === 'RD-2026-01438'));
});

test('empresa suspensa não recebe ordens e, com contrato, não é excluída', async () => {
  const ctx = novoContexto();
  await assert.rejects(() => ctx.agenda.agendar(BURACO, { equipeId: 'dre1', data: '2027-01-06' }), /ordens/);
  await assert.rejects(() => ctx.empresas.excluir('emp-b', 'Empresa B'), /histórico/);
  await assert.rejects(() => ctx.empresas.excluir('emp-e', 'errado'), /nome/);
  await ctx.empresas.excluir('emp-e', 'Empresa E');
  assert.equal(await ctx.repositorios.empresas.obter('emp-e'), null);
});

test('cadastra, suspende e reativa empresa', async () => {
  const ctx = novoContexto();
  const nova = await ctx.empresas.salvar({ nome: 'Empresa F', cnpj: '00.000.000/0001-00', servicos: [] });
  assert.equal((await ctx.empresas.suspender(nova.id, { ate: '2027-03-01', motivo: 'Atraso' })).situacao, 'suspensa');
  assert.equal((await ctx.empresas.reativar(nova.id)).situacao, 'ativa');
});

test('garantia: aponta o retorno e permite dispensar', async () => {
  const ctx = novoContexto();
  const { retornos } = await ctx.garantia.painel();
  assert.equal(retornos.length, 1);
  await ctx.garantia.dispensar(retornos[0].servico.id, retornos[0].novo.id);
  assert.equal((await ctx.garantia.painel()).retornos.length, 0);
});
