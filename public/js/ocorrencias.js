/** Agrupa os problemas registrados por dia e por bairro. */
export const SEM_BAIRRO = 'Sem bairro';

export function diaDe(t) {
  const d = new Date(t), n = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`;
}
export const textoDia = (dia) => dia.split('-').reverse().join('/');
export const bairroDe = (o) => o.endereco?.bairro || SEM_BAIRRO;

export function agrupar(lista, chave) {
  const grupos = new Map();
  for (const item of lista) {
    const k = chave(item);
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(item);
  }
  return grupos;
}
