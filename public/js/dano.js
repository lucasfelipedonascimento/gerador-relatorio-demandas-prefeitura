/**
 * Contorno do buraco e da rachadura. O segmentador (dano-area.onnx) dá uma nota para cada ponto do recorte: maior que
 * zero é estrago. Marca o trecho desfeito inteiro, com as pedras soltas dentro dele; não mede tamanho real nem gravidade.
 * O mesmo cálculo está em Dano.kt, no app Android: mudou aqui, mude lá.
 */
import { N } from '/js/tinta.js';

const NN = N * N;
const MENOR = 28, MAIOR = 48; // px da caixa na foto, menor e maior lado: abaixo disso o segmentador não foi treinado
const SOBRA = 0.05; // pedaço solto menor que esta fração do maior é ruído
const POUCO = 60; // pontos: menos que isso não dá para ver

export const daParaContornar = (largura, altura) => Math.min(largura, altura) >= MENOR && Math.max(largura, altura) >= MAIOR;

/** Mapa N x N para `pintar`: 1 estrago, 3 contorno. `canal`: 0 buraco, 1 rachadura. Nulo se não há o que mostrar. */
export function mapearDano(area, canal) {
  const dono = new Int32Array(NN), tamanhos = [0], pilha = new Int32Array(NN);
  const dentro = (i) => area[canal * NN + i] > 0;
  for (let i = 0; i < NN; i++) {
    if (dono[i] || !dentro(i)) continue;
    const id = tamanhos.length;
    let topo = 0, n = 0;
    pilha[topo++] = i; dono[i] = id;
    while (topo) {
      const k = pilha[--topo], x = k % N;
      n++;
      for (const v of [x > 0 ? k - 1 : -1, x < N - 1 ? k + 1 : -1, k - N, k + N]) {
        if (v >= 0 && v < NN && !dono[v] && dentro(v)) { dono[v] = id; pilha[topo++] = v; }
      }
    }
    tamanhos.push(n);
  }
  const maior = Math.max(...tamanhos);
  if (maior < POUCO) return null;
  const mapa = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) if (dono[i] && tamanhos[dono[i]] >= SOBRA * maior) mapa[i] = 1;
  for (let i = 0; i < NN; i++) {
    if (mapa[i]) continue;
    const x = i % N, y = Math.floor(i / N);
    for (let b = Math.max(0, y - 1); b <= Math.min(N - 1, y + 1) && !mapa[i]; b++) {
      for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a++) if (mapa[b * N + a] === 1) { mapa[i] = 3; break; }
    }
  }
  return mapa;
}
