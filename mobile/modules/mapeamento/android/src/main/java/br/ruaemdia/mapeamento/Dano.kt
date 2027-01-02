package br.ruaemdia.mapeamento

import kotlin.math.max
import kotlin.math.min

/*
 * Contorno do buraco e da rachadura. O segmentador (dano-area.onnx) dá uma nota para cada ponto do recorte: maior que
 * zero é estrago. Marca o trecho desfeito inteiro, com as pedras soltas dentro dele; não mede tamanho real nem gravidade.
 * O mesmo cálculo está em public/js/dano.js: mudou aqui, mude lá.
 */

private const val NN = N * N
private const val MENOR = 28f // px da caixa na foto, menor e maior lado: abaixo disso o segmentador não foi treinado
private const val MAIOR = 48f
private const val SOBRA = 0.05 // pedaço solto menor que esta fração do maior é ruído
private const val POUCO = 60 // pontos: menos que isso não dá para ver

fun daParaContornar(largura: Float, altura: Float) = min(largura, altura) >= MENOR && max(largura, altura) >= MAIOR

/** Mapa N x N para [pintar]: 1 estrago, 3 contorno. [canal]: 0 buraco, 1 rachadura. Nulo se não há o que mostrar. */
fun mapearDano(area: FloatArray, canal: Int): IntArray? {
    val dono = IntArray(NN)
    val tamanhos = arrayListOf(0)
    val pilha = IntArray(NN)
    fun dentro(i: Int) = area[canal * NN + i] > 0
    for (i in 0 until NN) {
        if (dono[i] != 0 || !dentro(i)) continue
        val id = tamanhos.size
        var topo = 0
        var n = 0
        pilha[topo++] = i
        dono[i] = id
        while (topo > 0) {
            val k = pilha[--topo]
            val x = k % N
            n++
            for (v in intArrayOf(if (x > 0) k - 1 else -1, if (x < N - 1) k + 1 else -1, k - N, k + N)) {
                if (v in 0 until NN && dono[v] == 0 && dentro(v)) {
                    dono[v] = id
                    pilha[topo++] = v
                }
            }
        }
        tamanhos.add(n)
    }
    val maior = tamanhos.max()
    if (maior < POUCO) return null
    val mapa = IntArray(NN) { if (dono[it] != 0 && tamanhos[dono[it]] >= SOBRA * maior) 1 else 0 }
    for (i in 0 until NN) {
        if (mapa[i] != 0) continue
        val x = i % N
        val y = i / N
        val encosta = (max(0, y - 1)..min(N - 1, y + 1)).any { b -> (max(0, x - 1)..min(N - 1, x + 1)).any { a -> mapa[b * N + a] == 1 } }
        if (encosta) mapa[i] = 3
    }
    return mapa
}
