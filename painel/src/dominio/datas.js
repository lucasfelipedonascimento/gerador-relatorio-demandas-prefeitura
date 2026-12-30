/** Datas são textos AAAA-MM-DD, como num banco. Contas em UTC para o fuso não trocar o dia. */
const DIA = 86_400_000;
const paraMs = (data) => Date.parse(`${data}T00:00:00Z`);

export const somarDias = (data, dias) => new Date(paraMs(data) + dias * DIA).toISOString().slice(0, 10);
export const diasEntre = (inicio, fim) => Math.round((paraMs(fim) - paraMs(inicio)) / DIA);

export function somarMeses(data, meses) {
  const d = new Date(paraMs(data));
  d.setUTCMonth(d.getUTCMonth() + meses);
  return d.toISOString().slice(0, 10);
}

export const formatarDiaMes = (data) => (data ? `${data.slice(8, 10)}/${data.slice(5, 7)}` : '—');
export const formatarData = (data) => (data ? `${formatarDiaMes(data)}/${data.slice(0, 4)}` : '—');

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const diaDaSemana = (data) => SEMANA[new Date(paraMs(data)).getUTCDay()];

export function segundaFeiraDe(data) {
  const dia = new Date(paraMs(data)).getUTCDay();
  return somarDias(data, dia === 0 ? -6 : 1 - dia);
}
