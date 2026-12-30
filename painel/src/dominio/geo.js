const METROS_POR_GRAU = 111_195;

export function distanciaEmMetros(a, b) {
  const kx = METROS_POR_GRAU * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((b.lon - a.lon) * kx, (b.lat - a.lat) * METROS_POR_GRAU);
}
