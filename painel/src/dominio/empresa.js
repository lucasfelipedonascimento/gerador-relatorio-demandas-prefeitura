export const SITUACOES_DE_EMPRESA = { ativa: 'Ativa', suspensa: 'Suspensa', bloqueada: 'Bloqueada' };

export const podeReceberOrdens = (empresa, hoje) =>
  empresa.situacao === 'ativa' || (empresa.situacao === 'suspensa' && empresa.suspensaAte < hoje);

/** Com contrato ou ordem de serviço, o cadastro fica guardado para auditoria. */
export const podeExcluir = (empresa, ordens) => !empresa.contrato && ordens.length === 0;

export function validarCadastro({ nome, cnpj, email, inicio, fim, garantiaMeses }) {
  const erros = [];
  if (!nome?.trim()) erros.push('Informe a razão social.');
  if (!/^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(cnpj ?? '')) erros.push('CNPJ precisa ter 14 números.');
  if (email && !/^\S+@\S+\.\S+$/.test(email)) erros.push('E-mail inválido.');
  if (inicio && fim && fim < inicio) erros.push('O contrato termina antes de começar.');
  if (garantiaMeses && !(Number(garantiaMeses) >= 0)) erros.push('Garantia inválida.');
  return erros;
}
