/** Guarda o convite de instalação do navegador (Android/computador). */
let convite = null;
const ouvintes = new Set();

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); convite = e; ouvintes.forEach((f) => f()); });
window.addEventListener('appinstalled', () => { convite = null; ouvintes.forEach((f) => f()); });

export const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const podeInstalar = () => !!convite;
export function aoMudar(f) { ouvintes.add(f); return () => ouvintes.delete(f); }

export async function instalarAgora() {
  if (!convite) return false;
  const c = convite; convite = null;
  await c.prompt();
  const { outcome } = await c.userChoice;
  return outcome === 'accepted';
}
