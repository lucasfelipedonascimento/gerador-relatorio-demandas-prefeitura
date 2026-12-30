import { distanciaEmMetros } from './geo.js';

export const PRECISAO_MAXIMA = 30; // metros
export const DISTANCIA_MAXIMA = 50; // metros

/** A foto do serviço só vale com GPS preciso e tirada no ponto do chamado. */
export function validarEvidencia(solicitacao, { foto, lat, lon, precisao }) {
  if (!foto) return 'Tire a foto do serviço pronto.';
  if (lat == null || lon == null) return 'Sem localização, a foto não é aceita.';
  if (precisao > PRECISAO_MAXIMA) return `GPS impreciso (${Math.round(precisao)} m). Espere e tente de novo.`;
  const distancia = Math.round(distanciaEmMetros(solicitacao, { lat, lon }));
  if (distancia > DISTANCIA_MAXIMA) return `Foto tirada a ${distancia} m do ponto do chamado.`;
  return null;
}
