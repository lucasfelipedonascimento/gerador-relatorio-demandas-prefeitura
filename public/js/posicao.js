/** Onde um problema foi registrado: a média das últimas leituras boas do GPS, em vez de uma leitura só.
 *  As mesmas regras do app (Posicao.kt). */

const JANELA_MEDIA = 5000; // ms: leituras que entram na média
const PRECISAO_MEDIA = 25; // m: leituras piores ficam fora da média
const MANTER = 10000; // ms: o que fica guardado
const METROS_POR_GRAU = 111195;

/** Leva a leitura para a frente pelo quanto a pessoa andou desde então (no carro, a média pura ficaria para trás). */
function adiantar(l, segundos) {
  if (!(l.vel >= 0.5) || !Number.isFinite(l.rumo) || segundos <= 0) return [l.lat, l.lon];
  const d = l.vel * segundos, rumo = (l.rumo * Math.PI) / 180;
  return [l.lat + (d * Math.cos(rumo)) / METROS_POR_GRAU,
    l.lon + (d * Math.sin(rumo)) / (METROS_POR_GRAU * Math.cos((l.lat * Math.PI) / 180))];
}

export function criarGps() {
  let leituras = [];
  return {
    limpar() { leituras = []; },

    /** l: { lat, lon, precisao, t, vel, rumo } */
    guardar(l) {
      leituras.push(l);
      leituras = leituras.filter((x) => l.t - x.t <= MANTER);
    },

    /** { lat, lon, precisao, t } ou null sem leitura. precisao: o erro provável da média, em metros. */
    onde(agora = Date.now()) {
      const ultima = leituras.at(-1);
      if (!ultima) return null;
      const boas = leituras.filter((x) => agora - x.t <= JANELA_MEDIA && x.precisao <= PRECISAO_MEDIA);
      let { lat, lon, precisao } = ultima;
      if (boas.length) {
        let soma = 0, sLat = 0, sLon = 0, sPrec = 0;
        for (const b of boas) {
          const [la, lo] = adiantar(b, (agora - b.t) / 1000);
          const w = 1 / Math.max(1, b.precisao) ** 2;
          soma += w; sLat += w * la; sLon += w * lo; sPrec += w * b.precisao;
        }
        lat = sLat / soma; lon = sLon / soma;
        // leituras seguidas erram parecido: a média melhora, mas não na proporção do número de leituras
        precisao = Math.max(3, sPrec / soma / Math.sqrt(Math.min(boas.length, 4)));
      }
      return { lat, lon, precisao, t: ultima.t };
    },
  };
}
