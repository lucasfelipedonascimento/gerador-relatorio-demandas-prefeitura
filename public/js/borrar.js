/** Borrar à mão o que a detecção deixou passar: rosto, placa de carro, documento. */
import { canvasParaBlob, el, emCanvas, pixelar } from '/js/util.js';
import { botao, folha } from '/js/ui.js';

/** Abre a foto para marcar áreas com o dedo. Devolve a foto nova, ou null se nada foi borrado. */
export async function borrarArea(blob) {
  const foto = await emCanvas(blob);
  const tela = el('canvas', { class: 'borrar', width: foto.width, height: foto.height, 'aria-label': 'Arraste sobre o que deve ser borrado' });
  const areas = [];
  let inicio = null, atual = null, aplicar = null;

  const desenhar = () => {
    const g = tela.getContext('2d');
    g.drawImage(foto, 0, 0);
    g.lineWidth = Math.max(3, foto.width / 150);
    g.strokeStyle = '#ffb81c';
    for (const [x, y, w, h] of atual ? [...areas, atual] : areas) g.strokeRect(x * foto.width, y * foto.height, w * foto.width, h * foto.height);
  };
  const ponto = (e) => {
    const r = tela.getBoundingClientRect(), entre = (v) => Math.min(1, Math.max(0, v));
    return [entre((e.clientX - r.left) / r.width), entre((e.clientY - r.top) / r.height)];
  };
  tela.addEventListener('pointerdown', (e) => { tela.setPointerCapture(e.pointerId); inicio = ponto(e); });
  tela.addEventListener('pointermove', (e) => {
    if (!inicio) return;
    const [x, y] = ponto(e);
    atual = [Math.min(x, inicio[0]), Math.min(y, inicio[1]), Math.abs(x - inicio[0]), Math.abs(y - inicio[1])];
    desenhar();
  });
  const soltar = () => {
    if (atual && atual[2] > 0.02 && atual[3] > 0.02) areas.push(atual);
    inicio = atual = null;
    aplicar.disabled = !areas.length;
    desenhar();
  };
  tela.addEventListener('pointerup', soltar);
  tela.addEventListener('pointercancel', soltar);

  return new Promise((ok) => {
    let resultado = null;
    aplicar = botao('Borrar', {
      disabled: true,
      onclick: async () => {
        aplicar.disabled = true;
        resultado = await canvasParaBlob(pixelar(foto, areas), 0.85);
        d.close();
      },
    });
    const d = folha(
      el('h2', {}, 'Borrar área'),
      el('p', { class: 'suave' }, 'Arraste o dedo sobre rostos ou placas. Depois de borrar, não dá para desfazer.'),
      tela, aplicar, botao('Cancelar', { onclick: () => d.close() }, 'texto'));
    d.addEventListener('close', () => ok(resultado));
    desenhar();
  });
}
