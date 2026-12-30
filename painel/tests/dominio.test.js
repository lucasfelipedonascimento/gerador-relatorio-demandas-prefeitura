import { test } from 'node:test';
import assert from 'node:assert/strict';
import { somarDias, somarMeses, segundaFeiraDe } from '../src/dominio/datas.js';
import { mudarSituacao } from '../src/dominio/situacoes.js';
import { sugerirPrioridade } from '../src/dominio/prioridade.js';
import { encontrarRetornos } from '../src/dominio/garantia.js';
import { validarEvidencia } from '../src/dominio/evidencia.js';
import { podeExcluir, podeReceberOrdens, validarCadastro } from '../src/dominio/empresa.js';

const PONTO = { lat: -7.1654, lon: -34.8395 };
const EVENTO = { data: '2026-12-29', texto: 't', autor: 'a' };

test('contas com datas', () => {
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(somarMeses('2026-10-14', 6), '2027-04-14');
  assert.equal(segundaFeiraDe('2027-01-03'), '2026-12-28');
});

test('só permite as passagens de situação previstas', () => {
  const nova = mudarSituacao({ situacao: 'recebida' }, 'emAnalise', EVENTO);
  assert.equal(nova.situacao, 'emAnalise');
  assert.equal(nova.historico.length, 1);
  assert.throws(() => mudarSituacao({ situacao: 'naoSeraFeita' }, 'agendada', EVENTO));
});

test('sugere prioridade pelo risco e pelo número de registros', () => {
  assert.equal(sugerirPrioridade({ tipo: 'buraco', registros: 3 }), 'alta');
  assert.equal(sugerirPrioridade({ tipo: 'buraco', registros: 1 }), 'media');
  assert.equal(sugerirPrioridade({ tipo: 'mato', registros: 1 }), 'baixa');
});

test('aponta o defeito que voltou perto e dentro da garantia', () => {
  const servico = { id: 's', tipo: 'buraco', situacao: 'concluida', concluidaEm: '2026-10-14', garantiaAte: '2027-04-14', ...PONTO };
  const novo = { id: 'n', tipo: 'buraco', situacao: 'recebida', criadaEm: '2026-12-28', ...PONTO };
  const achar = (s, n) => encontrarRetornos([s, n], '2026-12-29').length;
  assert.equal(achar(servico, novo), 1);
  assert.equal(achar(servico, { ...novo, lat: PONTO.lat + 0.001 }), 0);
  assert.equal(achar({ ...servico, garantiaAte: '2026-12-01' }, novo), 0);
  assert.equal(achar({ ...servico, garantiaDispensada: ['n'] }, novo), 0);
});

test('a foto do serviço exige GPS preciso no local', () => {
  const boa = { foto: 'data:x', precisao: 6, ...PONTO };
  assert.equal(validarEvidencia(PONTO, boa), null);
  assert.match(validarEvidencia(PONTO, { ...boa, lat: null }), /localização/);
  assert.match(validarEvidencia(PONTO, { ...boa, precisao: 80 }), /impreciso/);
  assert.match(validarEvidencia(PONTO, { ...boa, lat: PONTO.lat + 0.01 }), /do ponto/);
});

test('regras de empresa', () => {
  assert.equal(podeReceberOrdens({ situacao: 'suspensa', suspensaAte: '2027-02-28' }, '2026-12-29'), false);
  assert.equal(podeReceberOrdens({ situacao: 'suspensa', suspensaAte: '2026-12-01' }, '2026-12-29'), true);
  assert.equal(podeExcluir({ contrato: 'CT' }, []), false);
  assert.equal(validarCadastro({ nome: 'X', cnpj: '00.000.000/0000-00' }).length, 0);
  assert.equal(validarCadastro({ nome: '', cnpj: '1' }).length, 2);
});
