/** Resolve quando o service worker já está interceptando a página. Os arquivos
 *  grandes esperam por isso; senão, na primeira visita, não seriam guardados. */
export const controlado = !('serviceWorker' in navigator) || navigator.serviceWorker.controller
  ? Promise.resolve()
  : new Promise((ok) => {
    navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true });
    setTimeout(ok, 4000); // sem modo offline (aba anônima etc.): segue mesmo assim
  });
