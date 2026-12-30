/** Solicitações fictícias: os casos mostrados na apresentação e um volume de fundo. */
import { somarDias, somarMeses } from '../../dominio/datas.js';
import { responsavelPeloTipo, BAIRROS } from '../../dominio/tipos.js';
import { sugerirPrioridade } from '../../dominio/prioridade.js';

const CENTROS = {
  Mangabeira: [-7.1654, -34.8395], Valentina: [-7.1958, -34.8432], Bancários: [-7.1493, -34.8380],
  Torre: [-7.1205, -34.8620], Manaíra: [-7.0975, -34.8355], Centro: [-7.1195, -34.8805],
};

function criar(numero, tipo, rua, bairro, situacao, extra = {}) {
  const [lat, lon] = CENTROS[bairro];
  const base = { registros: 1, criadaEm: '2026-12-20', ...extra };
  return {
    id: `RD-2026-${String(numero).padStart(5, '0')}`,
    tipo, rua, bairro, situacao, lat, lon,
    responsavel: responsavelPeloTipo(tipo),
    prioridade: sugerirPrioridade({ tipo, registros: base.registros }),
    historico: [{ data: base.criadaEm, texto: 'Recebida pelo aplicativo', autor: 'Cidadão' }],
    ...base,
  };
}

const concluida = (data, empresaId, equipeId) => ({
  concluidaEm: data, garantiaAte: somarMeses(data, 6), empresaId, equipeId,
});
const agendada = (data, equipeId, empresaId) => ({ agendadaPara: data, equipeId, empresaId });

const DESTAQUES = [
  criar(1432, 'buraco', 'Rua Everaldo Gonçalves do Nascimento, 117', 'Mangabeira', 'recebida', { registros: 14, criadaEm: '2026-12-06', minha: true }),
  criar(1433, 'bueiro', 'Rua das Acácias, 40', 'Valentina', 'recebida', { registros: 6 }),
  criar(1434, 'lixo', 'Av. Principal, 900', 'Bancários', 'recebida', { registros: 3 }),
  criar(1435, 'placa', 'Rua do Sol, 15', 'Torre', 'recebida'),
  criar(1436, 'vazamento', 'Rua das Flores, 10', 'Manaíra', 'recebida', { registros: 4 }),
  criar(1437, 'mato', 'Praça Central', 'Bancários', 'recebida', { registros: 2 }),
  criar(1301, 'buraco', 'Rua das Oliveiras, 22', 'Mangabeira', 'agendada', { registros: 7, ...agendada('2026-12-29', 'asf2', 'emp-a') }),
  criar(1302, 'mato', 'Rua do Bosque, 55', 'Bancários', 'agendada', agendada('2027-01-07', 'lim1', 'emp-c')),
  criar(1303, 'faixa', 'Av. da Escola, 300', 'Torre', 'agendada', agendada('2027-01-08', 'sin1')),
  criar(1100, 'buraco', 'Av. Principal, 900', 'Bancários', 'concluida', { criadaEm: '2026-10-01', ...concluida('2026-10-14', 'emp-a', 'asf1') }),
  criar(1101, 'bueiro', 'Rua do Sol, 80', 'Torre', 'concluida', { criadaEm: '2026-10-20', ...concluida('2026-11-02', 'emp-b', 'dre1') }),
  criar(1438, 'buraco', 'Av. Principal, 900', 'Bancários', 'recebida', { registros: 4, criadaEm: '2026-12-28' }),
  criar(1200, 'recapeamento', 'Rua das Acácias', 'Valentina', 'emLicitacao', { criadaEm: '2026-10-16', licitacaoId: 'lic-014', minha: true }),
  criar(1201, 'vazamento', 'Rua das Flores, 90', 'Manaíra', 'naoSeraFeita', { destino: 'Cagepa', motivoRecusa: 'Rede de água não é municipal', minha: true }),
  criar(1202, 'fiacao', 'Rua do Sol, 200', 'Torre', 'naoSeraFeita', { destino: 'Energisa', motivoRecusa: 'Rede elétrica' }),
];

const TOTAIS = { recebida: 38, emAnalise: 64, emLicitacao: 112, agendada: 87, emExecucao: 19, concluida: 143, naoSeraFeita: 26 };
const TIPOS_DE_FUNDO = ['buraco', 'buraco', 'lixo', 'iluminacao', 'mato', 'faixa', 'bueiro', 'placa', 'entulho'];
const EQUIPE_POR_SECRETARIA = { SEINFRA: ['asf1', 'emp-a'], EMLUR: ['lim1', 'emp-c'], SEMOB: ['sin1'] };
const LICITACOES_DE_FUNDO = ['lic-014', 'lic-021', 'lic-017', 'lic-009'];

function detalhesDeFundo(situacao, i, tipo) {
  const [equipeId, empresaId] = EQUIPE_POR_SECRETARIA[responsavelPeloTipo(tipo)];
  if (situacao === 'agendada') return agendada(somarDias('2026-12-29', i % 11), equipeId, empresaId);
  if (situacao === 'emExecucao') return agendada('2026-12-29', equipeId, empresaId);
  if (situacao === 'concluida') return concluida(somarDias('2026-12-01', i % 28), empresaId, equipeId);
  if (situacao === 'emLicitacao') return { licitacaoId: LICITACOES_DE_FUNDO[i % 4] };
  if (situacao === 'naoSeraFeita') return { destino: 'Cagepa', motivoRecusa: 'Rede de água não é municipal' };
  return {};
}

/** Completa cada situação até o total, sempre com os mesmos dados. */
function gerarFundo(destaques) {
  let numero = 2000;
  return Object.entries(TOTAIS).flatMap(([situacao, total]) => {
    const faltam = total - destaques.filter((s) => s.situacao === situacao).length;
    return Array.from({ length: faltam }, (_, i) => {
      numero += 1;
      const tipo = TIPOS_DE_FUNDO[numero % TIPOS_DE_FUNDO.length];
      const bairro = BAIRROS[numero % BAIRROS.length];
      const item = criar(numero, tipo, `Rua ${numero - 1900}, ${(numero * 7) % 900}`, bairro, situacao, {
        criadaEm: somarDias('2026-12-28', -(1 + (numero % 24))), ...detalhesDeFundo(situacao, i, tipo),
      });
      // espalha os pontos para não caírem todos no mesmo lugar
      return { ...item, lat: item.lat + (((numero * 37) % 41) - 20) * 0.00035, lon: item.lon + (((numero * 53) % 43) - 21) * 0.00035 };
    });
  });
}

export const SOLICITACOES = [...DESTAQUES, ...gerarFundo(DESTAQUES)];
