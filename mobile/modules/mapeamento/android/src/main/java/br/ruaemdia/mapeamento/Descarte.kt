package br.ruaemdia.mapeamento

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/*
 * Lê as saídas dos modelos de descarte (descarte.onnx) e de pichação (pichacao.onnx): a chance, de 0 a 1, em mapas de
 * 256 x 256. Descarte: 0 entulho, 1 lixo, 2 galhos, 3 material de obra, 4 mato, 5 planta que não é problema. Os dois
 * últimos e o material existem para não serem confundidos com os outros: nunca viram registro.
 * O mesmo cálculo está em public/js/descarte.js: mudou aqui, mude lá.
 */
private const val GG = G * G
private const val MINIMO = 0.01 * GG // mancha menor que 1% da foto fica para quando estiver mais perto
// entulho e lixo: a chance de cada ponto e a média da mancha
private const val CORTE = 0.6
private const val CERTEZA = 0.7
private const val CORTE_FRACO = 0.5
private const val MINIMO_FRACO = 0.005 * GG
private const val GALHOS = 0.7
private const val GALHOS_CERTEZA = 0.88
private const val MATO = 0.6
private const val MATO_VERDE = 0.06 // folha seca, sarjeta escura e chão tremido davam 0,05 ou menos; o mato, 0,08 ou mais
private const val QUASE = 0.64 // galhos e mato: nunca basta uma foto só, espera a segunda
// "entulho" em cima da faixa de pedestre: o modelo se confundiu
private const val FAIXA_MINIMA = 0.03
private const val FAIXA_COBERTA = 0.3
private const val PICHADO = 0.8
private const val PICHADO_AREA = 0.005
private const val PICHADO_BORDA = 0.5
private const val PRESO = 0.6

/** Cores de Tinta.kt: por dentro e na borda. */
private val CORES_DE = mapOf("entulho" to (5 to 6), "lixo" to (7 to 8), "poda" to (9 to 10), "pichacao" to (11 to 12), "mato" to (13 to 14))

/** Tipos que a IA contorna em cores. */
val CONTORNADOS: Set<String> = CORES_DE.keys

/** Uma mancha: [l], os pontos dela; [caixa], em fração do mapa. */
class Mancha(val tipo: String, val conf: Double, val l: IntArray) {
    val caixa = caixaDe(l)
    val suja get() = tipo == "lixo" || tipo == "entulho"
}

private inline fun media(l: IntArray, f: (Int) -> Number): Double {
    var s = 0.0
    for (i in l) s += f(i).toDouble()
    return s / l.size
}

private fun maiorEntre(d: FloatArray, i: Int, de: Int, ate: Int): Float {
    var m = 0f
    for (c in de..ate) m = max(m, d[c * GG + i])
    return m
}

/** Entulho, lixo ou os dois: no monte misturado cada nota sozinha fica baixa. */
private fun sujo(d: FloatArray, i: Int) = 1 - (1 - d[i].toDouble()) * (1 - d[GG + i].toDouble())

/** Parte da borda de baixo da mancha que encosta no chão: a copa da árvore por cima do muro não é mato alto. */
private fun noChao(l: IntArray, p: FloatArray): Double {
    val base = IntArray(G) { -1 }
    for (i in l) base[i % G] = max(base[i % G], i / G)
    fun temPiso(i: Int) = (8..12).any { p[it * GG + i] > p[7 * GG + i] }
    var colunas = 0
    var apoiadas = 0
    for (x in 0 until G) {
        if (base[x] < 0) continue
        colunas++
        if (base[x] >= G - 8 || (base[x] + 1..min(G - 1, base[x] + 12)).any { temPiso(it * G + x) }) apoiadas++
    }
    return apoiadas / colunas.toDouble()
}

/** Parte da mancha em cima de piso duro (asfalto, paralelepípedo, calçada, meio-fio): mato não nasce ali. */
private fun pisoDuro(l: IntArray, p: FloatArray): Double = l.count { i ->
    var piso = 7
    for (c in 8..12) if (p[c * GG + i] > p[piso * GG + i]) piso = c
    piso > 7 && piso != 10 // 7 é nada e 10 é terra
} / l.size.toDouble()

/** Da sujeira que há na mancha, quanto é entulho: de 0 (só lixo) a 1 (só entulho). */
fun parteEntulho(l: IntArray, d: FloatArray): Double {
    val e = media(l) { d[it] }
    return e / (e + media(l) { d[GG + it] })
}

/** Quanto cada ponto do mapa puxa para o verde. [cores]: os pontos do quadrado que os modelos leem, 2G x 2G. */
fun verdeDe(cores: IntArray): (Int) -> Double = { i ->
    val j = 2 * (i / G) * 2 * G + 2 * (i % G)
    fun cor(desvio: Int) = ((cores[j] shr desvio and 255) + (cores[j + 1] shr desvio and 255) + (cores[j + 2 * G] shr desvio and 255) + (cores[j + 2 * G + 1] shr desvio and 255)) / 255.0
    val r = cor(16)
    val v = cor(8)
    val a = cor(0)
    (2 * v - r - a) / (r + v + a + 4 / 255.0)
}

/** Manchas de entulho ou lixo. Nenhuma se elas cobrem a faixa de pedestre: aí o modelo se confundiu. */
private fun sujeira(d: FloatArray, p: FloatArray, corte: Double, minimo: Double): List<IntArray> {
    var faixa = 0
    var coberta = 0
    for (i in 0 until GG) if (p[13 * GG + i] > 0) {
        faixa++
        if (sujo(d, i) >= CORTE) coberta++
    }
    if (faixa > FAIXA_MINIMA * GG && coberta >= FAIXA_COBERTA * faixa) return emptyList()
    return pedacos(minimo) { sujo(d, it) >= corte && sujo(d, it) >= maiorEntre(d, it, 2, 5) }
}

/** Manchas de entulho, lixo, galhos e mato, da maior para a menor. [d]: descarte; [p]: pintura; [verde]: [verdeDe]. */
fun lerDescarte(d: FloatArray, p: FloatArray, verde: ((Int) -> Double)? = null): List<Mancha> {
    val s = ArrayList<Mancha>()
    for (l in sujeira(d, p, CORTE, MINIMO)) {
        val conf = media(l) { sujo(d, it) }
        if (conf >= CERTEZA) s.add(Mancha(if (parteEntulho(l, d) >= 0.5) "entulho" else "lixo", conf, l))
    }
    fun procurar(tipo: String, c: Int, corte: Double, certeza: Double) {
        for (l in pedacos(MINIMO) { d[c * GG + it] >= corte && d[c * GG + it] >= maiorEntre(d, it, 0, 5) }) {
            val conf = media(l) { d[c * GG + it] }
            val mato = { noChao(l, p) >= 0.5 && pisoDuro(l, p) <= 0.5 && (verde == null || media(l, verde) >= MATO_VERDE) }
            if (conf >= certeza && (tipo != "mato" || mato())) s.add(Mancha(tipo, min(QUASE, conf), l))
        }
    }
    procurar("poda", 2, GALHOS, GALHOS_CERTEZA)
    procurar("mato", 4, MATO, 0.0)
    return s.sortedByDescending { it.l.size }
}

/**
 * A cena inteira (cena.onnx) disse lixo ou entulho e [lerDescarte] não achou: vale se houver ao menos um sinal fraco aqui.
 * Sem isso, areia de obra e calçada quebrada viravam entulho.
 */
fun confirmarCena(d: FloatArray, p: FloatArray, tipo: String, conf: Float): List<Mancha> =
    sujeira(d, p, CORTE_FRACO, MINIMO_FRACO).sortedByDescending { it.size }.map { Mancha(tipo, conf.toDouble(), it) }

/** Um achado por tipo, com o desenho de todas as manchas dele. */
fun juntarManchas(manchas: List<Mancha>): List<Pintado> = manchas.map { it.tipo }.distinct().map { tipo ->
    val m = manchas.filter { it.tipo == tipo }
    val (dentro, borda) = CORES_DE.getValue(tipo)
    Pintado(tipo, m.maxOf { it.conf }.toFloat(), m.map { it.caixa }, mapaDe(m.map { it.l }, dentro, borda))
}

/**
 * Foto em pé: a pichação é procurada no quadrado de cima e no de baixo. Aqui os dois viram um mapa da foto inteira.
 * [k]: quanto da altura da foto cada quadrado ocupa.
 */
fun juntarQuadrados(cima: FloatArray, baixo: FloatArray, k: Double): FloatArray {
    val r = FloatArray(GG)
    for (y in 0 until G) {
        val f = (y + 0.5) / G
        val a = if (f < k) floor(f / k * G).toInt() else -1
        val b = if (f >= 1 - k) min(G - 1, floor((f - 1 + k) / k * G).toInt()) else -1
        for (x in 0 until G) r[y * G + x] = max(if (a >= 0) cima[a * G + x] else 0f, if (b >= 0) baixo[b * G + x] else 0f)
    }
    return r
}

/** Há algo parecido com pichação: só então vale procurar placas, pessoas, bicicletas e motos. [k]: ver [juntarQuadrados]. */
fun talvezPichacao(q: FloatArray, k: Double = 1.0) = q.count { it >= PICHADO } >= PICHADO_AREA * k * GG

/**
 * Pichação e grafite, ou nulo. [proibidas]: caixas [x, y, largura, altura], em fração do mapa, de placa de trânsito,
 * pessoa, bicicleta e moto: o desenho da placa e a tatuagem não são pichação.
 */
fun lerPichacao(q: FloatArray, proibidas: List<DoubleArray>, k: Double = 1.0): Pintado? {
    val r = q.copyOf()
    fun dentro(i: Int): Boolean {
        val x = (i % G + 0.5) / G
        val y = (i / G + 0.5) / G
        return proibidas.any { (a, b, l, h) -> x >= a - 0.04 * l && x <= a + 1.04 * l && y >= b - 0.04 * h && y <= b + 1.04 * h }
    }
    if (proibidas.isNotEmpty()) for (l in pedacos(1.0) { q[it] > 0.4 }) if (l.count(::dentro) >= PRESO * l.size) for (i in l) r[i] = 0f
    if (!talvezPichacao(r, k)) return null
    val l = pedacos(0.003 * k * GG) { r[it] > PICHADO_BORDA }.filter { m -> m.any { r[it] >= PICHADO } }.sortedByDescending { it.size }
    if (l.isEmpty()) return null
    val (cor, borda) = CORES_DE.getValue("pichacao")
    return Pintado("pichacao", l.maxOf { m -> media(m) { r[it] } }.toFloat(), l.map(::caixaDe), mapaDe(l, cor, borda))
}
