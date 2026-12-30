/** Tipos de problema e quem responde por cada um. */
export const TIPOS = {
  buraco: { nome: 'Buraco na via', responsavel: 'SEINFRA' },
  rachadura: { nome: 'Rachadura no asfalto', responsavel: 'SEINFRA' },
  recapeamento: { nome: 'Recapeamento', responsavel: 'SEINFRA' },
  bueiro: { nome: 'Bueiro aberto ou danificado', responsavel: 'SEINFRA' },
  iluminacao: { nome: 'Iluminação apagada', responsavel: 'SEINFRA' },
  lixo: { nome: 'Lixo acumulado', responsavel: 'EMLUR' },
  entulho: { nome: 'Coleta de entulho', responsavel: 'EMLUR' },
  mato: { nome: 'Poda e mato alto', responsavel: 'EMLUR' },
  placa: { nome: 'Placa de trânsito vandalizada, suja ou danificada', responsavel: 'SEMOB' },
  faixa: { nome: 'Faixa apagada', responsavel: 'SEMOB' },
  lombada: { nome: 'Lombada apagada', responsavel: 'SEMOB' },
  semaforo: { nome: 'Pedido de semáforo', responsavel: 'SEMOB' },
  calcada: { nome: 'Muro ou calçada em risco', responsavel: 'SEDURB' },
  vazamento: { nome: 'Vazamento de água', responsavel: 'Cagepa' },
  fiacao: { nome: 'Poste ou fio solto', responsavel: 'Energisa' },
};

export const SECRETARIAS = ['SEINFRA', 'EMLUR', 'SEMOB', 'SEDURB'];
export const BAIRROS = ['Mangabeira', 'Valentina', 'Bancários', 'Torre', 'Manaíra', 'Centro'];

export const nomeDoTipo = (tipo) => TIPOS[tipo]?.nome ?? tipo;
export const responsavelPeloTipo = (tipo) => TIPOS[tipo]?.responsavel ?? 'SEDURB';
export const ehDaPrefeitura = (responsavel) => SECRETARIAS.includes(responsavel);
