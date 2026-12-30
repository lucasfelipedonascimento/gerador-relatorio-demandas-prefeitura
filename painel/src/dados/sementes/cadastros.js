/** Cadastros fictícios, só para a apresentação. */
const empresa = (id, nome, servicos, contrato, fim, situacao, noPrazo, reaberto, extra = {}) => ({
  id, nome, servicos, contrato, fim, situacao, noPrazo, reaberto,
  cnpj: '00.000.000/0000-00', responsavel: 'Responsável de exemplo', telefone: '(83) 90000-0000',
  email: 'contato@exemplo.com.br', inicio: '2026-01-05', garantiaMeses: 6,
  historico: [{ data: '2026-07-10', texto: 'Cadastrada', autor: 'Gestão' }],
  ...extra,
});

export const EMPRESAS = [
  empresa('emp-a', 'Empresa A', ['Tapa-buraco'], 'CT 11/2026', '2027-02-09', 'ativa', 84, 6),
  empresa('emp-b', 'Empresa B', ['Drenagem'], 'CT 07/2026', '2027-06-30', 'suspensa', 61, 11,
    { suspensaAte: '2027-02-28', motivo: 'Atrasos repetidos', processo: '045/2026' }),
  empresa('emp-c', 'Empresa C', ['Coleta e poda'], 'CT 03/2026', '2027-08-15', 'ativa', 93, 2),
  empresa('emp-d', 'Empresa D', ['Sinalização'], 'CT 02/2025', '2025-12-31', 'bloqueada', 48, 19,
    { motivo: 'Serviço não entregue', processo: '012/2026' }),
  empresa('emp-e', 'Empresa E', ['Iluminação'], '', '', 'ativa', null, null, { inicio: '' }),
];

export const EQUIPES = [
  { id: 'asf1', nome: 'Asfalto 1', secretaria: 'SEINFRA', empresaId: 'emp-a' },
  { id: 'asf2', nome: 'Asfalto 2', secretaria: 'SEINFRA', empresaId: 'emp-a' },
  { id: 'lim1', nome: 'Limpeza 1', secretaria: 'EMLUR', empresaId: 'emp-c' },
  { id: 'sin1', nome: 'Sinalização', secretaria: 'SEMOB' },
  { id: 'dre1', nome: 'Drenagem', secretaria: 'SEINFRA', empresaId: 'emp-b' },
];

export const LICITACOES = [
  { id: 'lic-014', objeto: 'Recapeamento de vias, lote 2', processo: 'PE 014/2026', etapa: 'Edital publicado · abertura 12/01', previsao: 'março' },
  { id: 'lic-021', objeto: 'Tapa-buraco, novo contrato', processo: 'PE 021/2026', etapa: 'Termo de referência', previsao: 'abril' },
  { id: 'lic-017', objeto: 'Sinalização horizontal', processo: 'PE 017/2026', etapa: 'Propostas em análise', previsao: 'fevereiro' },
  { id: 'lic-009', objeto: 'Peças para iluminação', processo: 'PE 009/2026', etapa: 'Recurso em julgamento', previsao: 'sem previsão' },
];
