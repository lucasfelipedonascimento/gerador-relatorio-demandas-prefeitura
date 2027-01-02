package br.ruaemdia.mapeamento

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/*
 * Lê a saída do modelo de pintura (pintura.onnx): 14 mapas de 256 x 256 sobre o quadrado de baixo da foto.
 * 0 linha, 1 linha amarela, 2 ciclofaixa, 3 lombada, 4 outra pintura, 5 gasta, 6 tinta; 7 a 12, piso (nada, asfalto,
 * paralelepípedo, terra, calçada, meio-fio), vale o maior; 13 faixa de pedestre. Nos demais, maior que zero é da classe.
 * O mesmo cálculo está em public/js/pintura.js: mudou aqui, mude lá.
 */
const val G = 256
private const val SINAL_FAIXA = -3f
private const val ASFALTO_NA_LINHA = 0.05 // parte da linha que precisa ser asfalto para a rua ter começado
private const val PONTOS_FAIXA = 60
private const val GG = G * G
// linha: área mínima e a partir de quanto a saída "gasta" vale. A quantidade de tinta não serve: a linha gasta de verdade sai quase cheia
private const val LINHA_AREA = 150
private const val LINHA_GASTA = 0.7
// ciclofaixa: tinta que resta (a da saída 6, corrigida pelo desgaste simulado) abaixo da qual está apagada
private const val CICLO_AREA = 400.0
private const val CICLO_TINTA = 0.35
private val LOMBADA_CORTE = ln(0.08 / 0.92)
private const val LOMBADA_AREA = 160.0
private const val QUASE = 0.64 // nota dos três: nunca basta uma foto só, espera a segunda

/** Maior ([alvo] 1) ou menor (0) valor da vizinhança de um mapa de zeros e uns. */
private fun vizinhos(v: IntArray, r: Int, alvo: Int): IntArray {
    fun passar(de: IntArray, passo: Int, fora: Int): IntArray {
        val para = IntArray(GG)
        for (l in 0 until G) for (c in 0 until G) {
            var q = 1 - alvo
            for (j in max(0, c - r)..min(G - 1, c + r)) if (de[l * fora + j * passo] == alvo) {
                q = alvo
                break
            }
            para[l * fora + c * passo] = q
        }
        return para
    }
    return passar(passar(v, 1, G), G, 1)
}

/** Onde há rua e onde não há carro nem pessoa, para completar a faixa. [w] x [h]: o quadrado da foto. */
class Piso(p: FloatArray, private val w: Int, private val h: Int) {
    private val ruas: IntArray
    private val livres: IntArray

    init {
        val r = IntArray(GG)
        val l = IntArray(GG)
        for (i in 0 until GG) {
            var piso = 7
            for (c in 8..12) if (p[c * GG + i] > p[piso * GG + i]) piso = c
            r[i] = if (piso == 8 || piso == 9 || p[4 * GG + i] > 0 || p[13 * GG + i] > 0) 1 else 0
            l[i] = if (piso > 7 || (0..6).any { p[it * GG + i] > 0 }) 1 else 0
        }
        ruas = vizinhos(vizinhos(r, 3, 1), 3, 0) // fecha furos
        livres = vizinhos(vizinhos(l, 1, 0), 1, 1) // tira fiapos
    }

    private fun em(mapa: IntArray, x: Double, y: Double) =
        mapa[min(G - 1, floor(y * G / h).toInt()) * G + min(G - 1, floor(x * G / w).toInt())] != 0
    fun rua(x: Double, y: Double) = em(ruas, x, y)
    fun livre(x: Double, y: Double) = em(livres, x, y)
}

/** O que foi lido na pintura; caixas em [x, y, largura, altura], frações do quadrado. [mapa], G x G, nas cores de [pintar]. */
class Pintado(val tipo: String, val conf: Float, val caixas: List<DoubleArray>, val mapa: IntArray? = null, val detalhe: String = "")

/** Pedaços ligados (oito vizinhos) onde [serve]. */
fun pedacos(minimo: Double, serve: (Int) -> Boolean): List<IntArray> {
    val visto = BooleanArray(GG)
    val l = IntArray(GG)
    val s = ArrayList<IntArray>()
    for (i in 0 until GG) {
        if (visto[i] || !serve(i)) continue
        var n = 1
        var q = 0
        l[0] = i
        visto[i] = true
        while (q < n) {
            val x = l[q] % G
            val y = l[q++] / G
            for (b in max(0, y - 1)..min(G - 1, y + 1)) for (a in max(0, x - 1)..min(G - 1, x + 1)) {
                val k = b * G + a
                if (!visto[k] && serve(k)) {
                    visto[k] = true
                    l[n++] = k
                }
            }
        }
        if (n >= minimo) s.add(l.copyOf(n))
    }
    return s
}

private class Traco(val l: IntArray) {
    val cx = l.sumOf { it % G }.toDouble() / l.size
    val cy = l.sumOf { it / G }.toDouble() / l.size
    val vx: Double
    val vy: Double
    val pontas: List<DoubleArray>
    val tam: Double

    init {
        var xx = 0.0
        var yy = 0.0
        var xy = 0.0
        for (i in l) {
            val a = i % G - cx
            val b = i / G - cy
            xx += a * a
            yy += b * b
            xy += a * b
        }
        val giro = 0.5 * atan2(2 * xy, xx - yy) // direção em que o traço é mais comprido
        vx = cos(giro)
        vy = sin(giro)
        var de = Double.POSITIVE_INFINITY
        var ate = Double.NEGATIVE_INFINITY
        for (i in l) {
            val s = (i % G - cx) * vx + (i / G - cy) * vy
            de = min(de, s)
            ate = max(ate, s)
        }
        pontas = listOf(de, ate).map { doubleArrayOf(cx + vx * it, cy + vy * it) }
        tam = ate - de + 1
    }
}

private class Linha(val l: IntArray, val continua: Boolean)

/** Junta os traços da mesma linha. */
private fun juntarTracos(p: FloatArray): List<Linha> {
    val t = pedacos(14.0) { p[it] > 0 }.map { Traco(it) }.sortedByDescending { it.tam }
    val dono = IntArray(t.size) { it }
    for (j in t.indices) for (k in 0 until j) {
        val y = t[j]
        val x = t[k]
        val fora = y.pontas.maxOf { abs(-(it[0] - x.cx) * x.vy + (it[1] - x.cy) * x.vx) }
        val vao = x.pontas.minOf { a -> y.pontas.minOf { b -> hypot(a[0] - b[0], a[1] - b[1]) } }
        if (fora < 3 + 0.04 * vao + 0.05 * y.tam && vao < 25 + 2.5 * max(y.tam, x.tam) && (y.tam < 8 || abs(x.vx * y.vx + x.vy * y.vy) > 0.97)) {
            dono[j] = dono[k]
            break
        }
    }
    return dono.distinct().map { g ->
        val m = t.filterIndexed { i, _ -> dono[i] == g }
        val s = m.flatMap { x -> x.pontas.map { it[0] * m[0].vx + it[1] * m[0].vy } }
        val vao = s.max() - s.min()
        Linha(m.flatMap { it.l.toList() }.toIntArray(), m.sumOf { it.tam } > 0.8 * vao && vao > 60 && m.maxOf { it.tam } > 0.5 * vao)
    }
}

private fun sigma(x: Float) = 1 / (1 + exp(-x.toDouble()))
private fun mediaEm(p: FloatArray, canal: Int, l: IntArray) = l.sumOf { sigma(p[canal * GG + it]) } / l.size

fun caixaDe(l: IntArray): DoubleArray {
    val x = l.minOf { it % G }
    val y = l.minOf { it / G }
    return intArrayOf(x, y, l.maxOf { it % G } + 1 - x, l.maxOf { it / G } + 1 - y).map { it / G.toDouble() }.toDoubleArray()
}

/** O desenho para a revisão: [dentro] a pintura gasta ou a mancha, [borda] o contorno, nas cores de [pintar]. */
fun mapaDe(lista: List<IntArray>, dentro: Int = 1, borda: Int = 3): IntArray {
    val m = IntArray(GG)
    for (l in lista) for (i in l) m[i] = 1
    val c = vizinhos(m, 1, 1)
    return IntArray(GG) { if (m[it] != 0) dentro else if (c[it] != 0) borda else 0 }
}

/**
 * Linha gasta, ciclofaixa apagada e lombada que aparecem na foto, um de cada tipo.
 * A lombada é só achada: se a pintura dela está apagada, quem diz é a pessoa.
 */
fun lerPinturas(p: FloatArray): List<Pintado> {
    val s = ArrayList<Pintado>()
    val linhas = juntarTracos(p).filter { it.l.size >= LINHA_AREA }.map { it to mediaEm(p, 5, it.l) }
        .filter { it.second > LINHA_GASTA }.sortedByDescending { min(QUASE, it.second) }
    if (linhas.isNotEmpty()) {
        val (a, nota) = linhas[0]
        val amarela = a.l.count { p[GG + it] > 0 } > 0.35 * a.l.size // a cor é a da linha toda: de longe o amarelo clareia
        s.add(
            Pintado(
                "linha", min(QUASE, nota).toFloat(), linhas.map { caixaDe(it.first.l) }, mapaDe(linhas.map { it.first.l }),
                "Linha ${if (amarela) "amarela" else "branca"} ${if (a.continua) "contínua" else "tracejada"}",
            ),
        )
    }
    val ciclo = pedacos(CICLO_AREA) { p[2 * GG + it] > 0 }.filter { 1.37 * mediaEm(p, 6, it) - 0.29 < CICLO_TINTA }
    if (ciclo.isNotEmpty()) s.add(Pintado("ciclofaixa", 0.6f, ciclo.map(::caixaDe), mapaDe(ciclo)))
    // a lombada é listrada: fecha os vãos entre as listras, na horizontal
    val junta = BooleanArray(GG)
    for (y in 0 until G) {
        var ultimo = -99
        for (x in 0 until G) if (p[3 * GG + y * G + x] > LOMBADA_CORTE) {
            if (x - ultimo <= 15) for (k in ultimo + 1 until x) junta[y * G + k] = true
            junta[y * G + x] = true
            ultimo = x
        }
    }
    val lombadas = pedacos(LOMBADA_AREA) { junta[it] }.map { l -> l to min(QUASE, l.maxOf { sigma(p[3 * GG + it]) }) }.sortedByDescending { it.second }
    if (lombadas.isNotEmpty()) s.add(Pintado("lombada", lombadas[0].second.toFloat(), lombadas.map { caixaDe(it.first) }))
    return s
}

/**
 * Há qualquer sinal de faixa de pedestre? Sem isso o detector de faixa, que é pesado, nem roda. O corte é baixo de
 * propósito: em 379 fotos com faixa achada pelo detector, deixou passar 376.
 */
fun podeTerFaixa(p: FloatArray): Boolean {
    var n = 0
    for (i in 13 * GG until 14 * GG) if (p[i] > SINAL_FAIXA && ++n >= PONTOS_FAIXA) return true
    return false
}

/** A altura, em fração do quadrado, em que o asfalto começa a aparecer: a rua ao longe. */
fun comecoDaRua(p: FloatArray): Float {
    for (y in 0 until G) {
        var n = 0
        for (i in y * G until (y + 1) * G) {
            var maior = 7
            for (c in 8 until 13) if (p[c * GG + i] > p[maior * GG + i]) maior = c
            if (maior == 8) n++
        }
        if (n >= ASFALTO_NA_LINHA * G) return y / G.toFloat()
    }
    return 0f
}

/** Quanto da caixa (x, y, largura, altura em fração do quadrado) é chão (asfalto, paralelepípedo, terra, calçada ou meio-fio). */
fun parteChao(p: FloatArray, x: Float, y: Float, l: Float, a: Float): Double {
    fun ponto(v: Float) = floor(v * G + 0.5).toInt()
    val x0 = ponto(x)
    val y0 = ponto(y)
    val x1 = max(ponto(x + l), x0 + 1)
    val y1 = max(ponto(y + a), y0 + 1)
    var n = 0
    for (j in max(0, y0) until min(G, y1)) for (i in max(0, x0) until min(G, x1)) {
        val k = j * G + i
        if ((8 until 13).any { p[it * GG + k] > p[7 * GG + k] }) n++
    }
    return n / ((x1 - x0) * (y1 - y0)).toDouble()
}

/** Quanto da caixa (x, y, largura, altura em fração do quadrado) o modelo de pintura também vê como faixa de pedestre. */
fun parteFaixa(p: FloatArray, x: Float, y: Float, l: Float, a: Float): Double {
    fun ponto(v: Float) = floor(v * G + 0.5).toInt()
    val x0 = max(0, ponto(x))
    val y0 = max(0, ponto(y))
    val x1 = min(G, max(ponto(x + l), x0 + 1))
    val y1 = min(G, max(ponto(y + a), y0 + 1))
    var n = 0
    for (j in y0 until y1) for (i in x0 until x1) if (p[13 * GG + j * G + i] > 0) n++
    return n / max(1, (x1 - x0) * (y1 - y0)).toDouble()
}
