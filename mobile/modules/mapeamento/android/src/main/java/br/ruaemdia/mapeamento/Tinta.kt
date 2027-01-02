package br.ruaemdia.mapeamento

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sqrt

/*
 * Mede a tinta que resta em cada listra de uma faixa de pedestre.
 * A faixa é um retângulo com listras de mesmo tamanho e mesmo espaço. O segmentador (faixa-area.onnx) diz onde ela
 * está. As listras que se veem dão a distância entre elas, já com a perspectiva; conta-se a tinta do retângulo inteiro
 * de cada uma e, onde o espaço mostra que falta uma listra no meio, ela entra como retângulo sem tinta nenhuma.
 * O mesmo cálculo está em public/js/tinta.js: mudou aqui, mude lá.
 */

/**
 * Tinta que resta na faixa de pedestre, de 0 a 1: na média das listras e na pior delas.
 * [mapa], N x N: 1 falta tinta, 2 tem tinta, 3 contorno da listra, 4 longe demais. [gasta]: nota do classificador (faixa-estado.onnx).
 * [faltam]: listras que sumiram inteiras. [longe]: há listra distante demais para medir. [grade]: onde cada listra está,
 * para FaixaInteira.kt seguir até o outro lado da rua.
 */
class Tinta(
    val media: Float, val pior: Float, val listras: Int, val mapa: IntArray, val gasta: Float = 0f,
    val faltam: Int = 0, val longe: Boolean = false, val grade: GradeFoto? = null,
) {
    val precisaPintar get() = gasta >= GASTA || media < LIMITE_MEDIA || pior < LIMITE_PIOR

    /** Desgaste tão claro que uma foto só basta. Listra que falta espera a segunda foto. */
    val evidente get() = gasta >= GASTA_CERTA || media < CERTA_MEDIA || (pior < CERTA_PIOR && faltam == 0)

    fun comNota(nota: Float) = Tinta(media, pior, listras, mapa, nota, faltam, longe, grade)

    /** O que fica guardado com o registro. */
    fun numeros() = listOf(media, pior, gasta, faltam.toFloat(), if (longe) 1f else 0f)
}

/** Listra [n] da medição: o centro dela na rua; [tinta] é nula na que está longe demais. */
class ListraVista(val n: Int, val centro: Double, val tinta: Double?, val sumiu: Boolean)

/** As contas da medição, nos pontos do recorte: direção das listras ([s0], [s1]), lados ([e], [d]), altura ([l0], [l1]), perspectiva [k], distância [t] e largura [a] das listras. */
class GradeFoto(
    val vira: Boolean, val s0: Double, val s1: Double, val e: Reta, val d: Reta, val l0: Double, val l1: Double,
    val k: Double, val t: Double, val a: Double, val listras: List<ListraVista>,
)

/** Listras sumidas que bastam para dizer que a faixa está apagada quando a medição do recorte não viu desgaste. */
const val SUMIDAS = 2

/** Pontos de cada lado do recorte. */
const val N = 160
/** Folga em volta da caixa do detector, a mesma do treino do segmentador. */
const val FOLGA_FAIXA = 0.1f
private const val NN = N * N
private const val C = (N - 1) / 2.0
private const val MINIMO = 0.3 // contraste mínimo, em fração do contraste forte da própria faixa
private const val FORA = 3.0 // peso de quem passa da beirada da faixa
private const val DENTRO = 0.3 // peso de quem fica aquém dela
// contraste atravessando as listras, em fração do asfalto: a vizinhança alta serve às listras de perto, a curta às finas, de longe
private const val ALTA = 20 // raio de cada uma, em pontos
private const val CURTA = 4
private const val ESTREITA = 5
private const val PARTE = 0.35 // contraste mínimo: na alta, parte do contraste forte da própria faixa; na curta, fixo
private const val NITIDA = 0.3
private const val BOA = 0.5 // ao medir, o ponto tem de ter esta fração do contraste da tinta boa da própria listra
private const val FINA = 3.0 // altura mínima da listra, em pontos: mais fina que isso, longe, a conta não vale
private const val ERRO = 0.18 // desvio aceito para a listra estar no lugar, em distâncias entre listras
private const val LARGURA_MIN = 0.28 // largura da listra, na mesma medida
private const val LARGURA_MAX = 0.7
private const val TIPICA = 0.47
private const val FALTAS = 2 // listras seguidas que podem ter sumido
// para aceitar que falta listra: custo de cada uma, quanto das vistas a grade explica e vantagem sobre a grade sem falta
private const val PENA = 0.04
private const val EXPLICA = 0.7
private const val VANTAGEM = 0.03
private const val FIRME = 0.5
private const val CLARA = 0.06 // ao fundo, a listra tem de ser esta fração mais clara que os vãos dos dois lados
private val AJUSTES = doubleArrayOf(0.0, -0.05, 0.05, -0.1, 0.1) // quanto o retângulo pode andar atrás da tinta, em distâncias entre listras
private const val VAZIA = 0.2 // na ponta, listra quase sem tinta não se distingue de rua sem listra: fica fora
private const val LARGURA_MINIMA = 90 // px da faixa na foto: longe demais, a conta não vale
private const val ALTURA_MINIMA = 30
private const val RESTO_MINIMO = 0.1 // tinta de uma listra quase apagada, que não chega a aparecer no perfil
private const val RESTO_MAXIMO = 0.75
private const val ALTURA_EM_PE = 24 // com o carro andando as listras aparecem em pé: dá para medir um pouco mais longe
private const val LIMITE_MEDIA = 0.65f // abaixo de um deles, a faixa precisa de pintura
private const val LIMITE_PIOR = 0.45f
private const val CERTA_MEDIA = 0.55f
private const val CERTA_PIOR = 0.35f
private const val GASTA = 0.8f // nota do classificador
private const val GASTA_CERTA = 0.9f

fun daParaMedir(largura: Float, altura: Float, andando: Boolean = false) =
    largura >= LARGURA_MINIMA && altura >= (if (andando) ALTURA_EM_PE else ALTURA_MINIMA)

// nada, falta tinta, tem tinta, contorno, longe demais
private val CORES = intArrayOf(
    0, 0xA5C0179B.toInt(), 0xA55FCF6A.toInt(), 0xFF005AFF.toInt(), 0x96E1E5EE.toInt(),
    // por dentro e na borda: entulho, lixo, galhos, pichação e mato (Descarte.kt; as mesmas cores em CONTORNOS, dados.ts)
    0x38FF8A1F, 0xFFFF8A1F.toInt(), 0x38FF50D8, 0xFFFF50D8.toInt(), 0x3835D0FF, 0xFF35D0FF.toInt(),
    0x38A98BFF, 0xFFA98BFF.toInt(), 0x38A6F03C, 0xFFA6F03C.toInt(),
)

/** O mapa em cores (ARGB), para desenhar por cima da foto. */
fun pintar(mapa: IntArray) = IntArray(mapa.size) { CORES[mapa[it]] }

private class Peso(val i: Int, val p: Double)

/** [px]: ARGB do recorte com folga. Reduz para N x N pela média da área: 3 canais de 0 a 1, como o segmentador espera. */
fun reduzir(px: IntArray, largura: Int, altura: Int): FloatArray {
    fun pesos(n: Int) = List(N) { i ->
        val a = i * n / N.toDouble()
        val b = (i + 1) * n / N.toDouble()
        (floor(a).toInt() until min(n, ceil(b).toInt())).map { Peso(it, (min(b, it + 1.0) - max(a, it.toDouble())) / (b - a)) }
    }
    val colunas = pesos(largura)
    val linhas = pesos(altura)
    val v = FloatArray(3 * NN)
    for (k in 0 until NN) {
        var r = 0.0
        var g = 0.0
        var b = 0.0
        for (l in linhas[k / N]) for (c in colunas[k % N]) {
            val cor = px[l.i * largura + c.i]
            val p = l.p * c.p
            r += (cor shr 16 and 255) * p
            g += (cor shr 8 and 255) * p
            b += (cor and 255) * p
        }
        v[k] = (r / 255).toFloat()
        v[NN + k] = (g / 255).toFloat()
        v[2 * NN + k] = (b / 255).toFloat()
    }
    return v
}

/** Aplica [conta] (origem, destino, início, passo, raio) nas linhas, com o raio [rx], e depois nas colunas, com o raio [ry]. */
private inline fun porEixo(v: FloatArray, rx: Int, ry: Int, conta: (FloatArray, FloatArray, Int, Int, Int) -> Unit): FloatArray {
    val meio = FloatArray(NN)
    val s = FloatArray(NN)
    for (y in 0 until N) conta(v, meio, y * N, 1, rx)
    for (x in 0 until N) conta(meio, s, x, N, ry)
    return s
}

private fun media(v: FloatArray, rx: Int, ry: Int = rx) = porEixo(v, rx, ry) { a, s, inicio, passo, raio ->
    fun em(i: Int) = a[inicio + (if (i < 0) -i else if (i >= N) 2 * N - 2 - i else i) * passo].toDouble() // espelha na borda
    var soma = 0.0
    for (i in -raio..raio) soma += em(i)
    for (i in 0 until N) {
        s[inicio + i * passo] = (soma / (2 * raio + 1)).toFloat()
        soma += em(i + raio + 1) - em(i - raio)
    }
}

/** Maior ([sinal] 1) ou menor (-1) valor da vizinhança. A fila guarda só quem ainda pode ser o maior. */
private fun extremo(v: FloatArray, rx: Int, ry: Int, sinal: Int): FloatArray {
    val fila = IntArray(N)
    return porEixo(v, rx, ry) { a, s, inicio, passo, raio ->
        var de = 0
        var ate = 0
        for (i in 0 until N + raio) {
            if (i < N) {
                val x = sinal * a[inicio + i * passo]
                while (ate > de && sinal * a[inicio + fila[ate - 1] * passo] <= x) ate--
                fila[ate++] = i
            }
            val c = i - raio
            if (c >= 0) {
                if (fila[de] < c - raio) de++
                s[inicio + c * passo] = a[inicio + fila[de] * passo]
            }
        }
    }
}

private fun mudar(v: IntArray, raio: Int, sinal: Int): IntArray {
    val s = extremo(FloatArray(NN) { v[it].toFloat() }, raio, raio, sinal)
    return IntArray(NN) { s[it].toInt() }
}

private fun quantil(valores: DoubleArray, q: Double): Double {
    val o = valores.sortedArray()
    val p = q * (o.size - 1)
    val i = floor(p).toInt()
    return o[i] + (p - i) * (o[min(i + 1, o.size - 1)] - o[i])
}

private fun virar(v: IntArray) = IntArray(NN) { v[it % N * N + it / N] }
private fun virar(v: FloatArray) = FloatArray(NN) { v[it % N * N + it / N] }

/** Só o maior pedaço da área, sem fiapos. */
private fun maiorPedaco(area: IntArray): IntArray {
    val de = IntArray(NN)
    val pilha = IntArray(NN)
    val tamanhos = arrayListOf(0)
    for (i in 0 until NN) {
        if (area[i] == 0 || de[i] != 0) continue
        val r = tamanhos.size
        var n = 1
        var total = 0
        de[i] = r
        pilha[0] = i
        while (n > 0) {
            val k = pilha[--n]
            total++
            for (b in max(0, k / N - 1)..min(N - 1, k / N + 1)) for (a in max(0, k % N - 1)..min(N - 1, k % N + 1)) {
                val o = b * N + a
                if (area[o] != 0 && de[o] == 0) {
                    de[o] = r
                    pilha[n++] = o
                }
            }
        }
        tamanhos.add(total)
    }
    val maior = tamanhos.indexOf(tamanhos.max())
    val s = IntArray(NN) { if (maior > 0 && de[it] == maior) 1 else 0 }
    val lisa = mudar(mudar(s, 7, -1), 7, 1)
    return if (lisa.sum() > 0.7 * s.sum()) lisa else s
}

/** Branco sobre o asfalto, só dentro da área: compara cada ponto com o claro e o escuro da vizinhança (sombra e farol mudam o brilho). */
private fun separarTinta(v: FloatArray, area: IntArray): IntArray {
    val liso = media(v, 1)
    val chao = media(extremo(liso, 20, 20, -1), 20)
    val topo = media(extremo(liso, 20, 20, 1), 20)
    val contraste = DoubleArray(NN) { (topo[it] - chao[it]).toDouble() }
    val minimo = max(12.0, MINIMO * quantil(contraste.filterIndexed { i, _ -> area[i] != 0 }.toDoubleArray(), 0.8))
    return IntArray(NN) { if (area[it] != 0 && v[it] - chao[it] > max(0.5 * contraste[it], minimo)) 1 else 0 }
}

/** [t]: pontos com tinta. [salto]: contraste de cada ponto com o asfalto. */
private class Atravessado(val t: IntArray, val salto: FloatArray)

/**
 * Compara cada ponto só com o que vem antes e depois dele, atravessando as listras (deitadas em [v]), e em proporção à luz
 * do lugar: na sombra, tinta e asfalto escurecem juntos.
 */
private fun separarAtravessado(v: FloatArray, area: IntArray): Atravessado {
    val liso = media(v, 1)
    val t = IntArray(NN)
    var salto = FloatArray(0)
    for (raio in intArrayOf(ALTA, CURTA)) {
        val chao = media(extremo(liso, ESTREITA, raio, -1), ESTREITA, raio)
        val topo = media(extremo(liso, ESTREITA, raio, 1), ESTREITA, raio)
        if (raio == ALTA) salto = FloatArray(NN) { (v[it] - chao[it]) / (chao[it] + 8) }
        val ponto = if (raio == ALTA) v else media(v, 3, 0)
        val minimo = if (raio != ALTA) NITIDA else {
            val c = (0 until NN).filter { area[it] != 0 }.map { ((topo[it] - chao[it]) / (chao[it] + 8)).toDouble() }
            max(0.12, PARTE * quantil(c.toDoubleArray(), 0.8))
        }
        for (i in 0 until NN) if (area[i] != 0 && ponto[i] - chao[i] > max(0.5 * (topo[i] - chao[i]), max(6.0, minimo * (chao[i] + 8)))) t[i] = 1
    }
    return Atravessado(t, salto)
}

private class Ajuste(val nota: Double, val s0: Double, val s1: Double)

/** Direção das listras: a que mais separa linhas com tinta de linhas sem tinta. A inclinação muda de uma ponta à outra (perspectiva). */
private fun ajustar(t: IntArray, area: IntArray): Ajuste {
    var melhor = Ajuste(-1.0, 0.0, 0.0)
    val f = IntArray(N)
    val q = IntArray(N)
    val total = area.sum().toDouble()
    val m = (0 until NN).sumOf { if (area[it] != 0) t[it] else 0 } / total
    fun testar(s0: Double, s1: Double) {
        f.fill(0)
        q.fill(0)
        for (y in 0 until N) {
            val s = s0 + s1 * (y - C) / C
            for (x in 0 until N) {
                val k = y * N + x
                if (area[k] == 0) continue
                val i = floor(y + s * (x - C) + 0.5).toInt().coerceIn(0, N - 1)
                q[i]++
                f[i] += t[k]
            }
        }
        var dif = 0.0
        for (i in 0 until N) if (q[i] > 0) {
            val d = f[i].toDouble() / q[i] - m
            dif += q[i] * d * d
        }
        if (dif / total > melhor.nota) melhor = Ajuste(dif / total, s0, s1)
    }
    for (i in -8..8) for (j in -4..4) testar(i / 10.0, j / 5.0)
    for (passo in doubleArrayOf(0.05, 0.025)) {
        val b = melhor
        for (i in -1..1) for (j in -1..1) testar(b.s0 + i * passo, b.s1 + 2 * j * passo)
    }
    return melhor
}

private class Ponta(val x: Double, val y: Double, val peso: Double)

/** Reta x = a * y + b. */
class Reta(val custo: Double, val a: Double, val b: Double) {
    fun em(y: Int) = a * y + b
}

/** Lado da faixa: reta que passa rente às pontas mais de fora. [lado]: 1 direita, -1 esquerda. */
private fun beirada(pontas: List<Ponta>, lado: Int): Reta {
    val maior = pontas.maxOf { it.peso }
    var melhor: Reta? = null
    for (i in pontas.indices) for (j in i until pontas.size) {
        val p = pontas[i]
        val o = pontas[j]
        if (i != j && abs(o.y - p.y) < 8) continue
        val a = if (i == j) 0.0 else (o.x - p.x) / (o.y - p.y)
        if (abs(a) > 2) continue
        var custo = if (i == j) 2 * maior else 0.0 // sem inclinação só se nenhuma outra servir
        for (k in pontas) {
            val r = lado * (k.x - (p.x + a * (k.y - p.y))) // positivo: a ponta passa da reta
            custo += k.peso * min(30.0, if (r > 0) FORA * r else -DENTRO * r)
        }
        if (melhor == null || custo < melhor.custo) melhor = Reta(custo, a, p.x - a * p.y)
    }
    return melhor!!
}

// --- listras iguais e à mesma distância: x é a posição na foto (0 a 1), u a posição na rua, k a perspectiva entre as duas
private val PERSPECTIVAS = DoubleArray(93) { exp(-2.3 + 0.05 * it) }
private fun paraU(x: Double, k: Double) = k * x / (1 + (k - 1) * x)

/** Listra que se vê no perfil. */
private class Banda(val de: Double, val ate: Double, val forca: Double)

private fun acharBandas(tinta: DoubleArray, pontos: DoubleArray): List<Banda> {
    fun juntar(v: DoubleArray) = DoubleArray(256) { 0.6 * (v.getOrNull(it - 1) ?: 0.0) + v[it] + 0.6 * (v.getOrNull(it + 1) ?: 0.0) }
    val c = juntar(pontos)
    val g = juntar(tinta)
    val pouco = 0.2 * quantil(c.filter { it > 0 }.toDoubleArray(), 0.9)
    for (i in 0 until 256) g[i] = if (c[i] < pouco) 0.0 else g[i] / max(c[i], 1.0)
    val cheias = g.filter { it > 0 }.toDoubleArray()
    if (cheias.isEmpty()) return emptyList()
    val alto = quantil(cheias, 0.92)
    val corte = max(0.12, 0.33 * alto)
    fun maior(a: Int, b: Int) = (a until b).maxOf { g[it] }
    // carro ou sombra podem emendar duas listras: separa no vale entre dois picos
    fun vale(a: Int, b: Int) = (a + 4 until b - 4).firstOrNull { v ->
        g[v] < 0.72 * min(maior(a, v), maior(v, b)) && g[v] == (max(a, v - 4) until min(b, v + 5)).minOf { g[it] }
    }
    val bandas = ArrayList<Banda>()
    var i = 0
    while (i < 256) {
        var fim = i
        while (fim < 256 && g[fim] > corte) fim++
        var a = i
        while (a < fim) {
            val b = vale(a, fim) ?: fim
            if (b - a >= 3) bandas.add(Banda(a / 256.0, b / 256.0, (a until b).sumOf { g[it] } / (b - a) / alto))
            a = b
        }
        i = max(fim, i) + 1
    }
    return bandas
}

/** O centro da listra n fica em o + n * t; a largura é a * t. [dono]: número da listra -> banda. */
private class Grade(val nota: Double, val k: Double, val t: Double, val o: Double, val a: Double, val dono: Map<Int, Int>)

/** A perspectiva e a distância que dão um número inteiro a cada listra vista. Número pulado é listra que falta. */
private fun numerar(bandas: List<Banda>, deitada: Boolean): Grade? {
    val n = bandas.size
    val borda = BooleanArray(n) { bandas[it].de < 0.012 || bandas[it].ate > 0.988 }
    val peso = DoubleArray(n) { val b = bandas[it]; ((b.ate - b.de) * 256).pow(0.25) * b.forca * (if (borda[it]) 0.5 else 1.0) }
    val total = peso.sum()
    for (i in 0 until n) peso[i] /= total
    val c = DoubleArray(n)
    val l = DoubleArray(n)
    val r = DoubleArray(n)
    /** Um número para cada banda; duas no mesmo número: fica a mais forte. */
    fun usar(o: Double, t: Double): Map<Int, Int> {
        val dono = LinkedHashMap<Int, Int>()
        for (q in 0 until n) {
            val x = (c[q] - o) / t
            val m = floor(x + 0.5).toInt()
            val s = l[q] / t
            r[q] = abs(x - m) * (if (borda[q]) 0.6 else 1.0)
            if (r[q] < ERRO && s < LARGURA_MAX + 0.1 && (s > LARGURA_MIN * 0.5 || borda[q]) && dono[m].let { it == null || peso[it] < peso[q] }) dono[m] = q
        }
        return dono
    }
    var inteira: Grade? = null
    var comFalta: Grade? = null
    for (k in PERSPECTIVAS) {
        if (deitada && k < 0.95) continue // listra deitada na foto: a de baixo está sempre mais perto
        for (i in 0 until n) {
            val x = paraU(bandas[i].de, k)
            val y = paraU(bandas[i].ate, k)
            c[i] = (x + y) / 2
            l[i] = y - x
        }
        for (i in 0 until n - 1) for (j in i + 1 until min(i + 3, n)) for (salto in 1..FALTAS + 1) {
            var o = c[i]
            var t = (c[j] - c[i]) / salto
            var dono: Map<Int, Int> = emptyMap()
            for (vez in 0 until 3) { // numera, ajusta a reta centro = o + n * t por mínimos quadrados e numera de novo
                dono = usar(o, t)
                if (dono.size < 2) break
                val w = dono.values.sumOf { peso[it] }
                val nm = dono.entries.sumOf { peso[it.value] * it.key } / w
                val cm = dono.values.sumOf { peso[it] * c[it] } / w
                t = dono.entries.sumOf { peso[it.value] * (it.key - nm) * (c[it.value] - cm) } / dono.entries.sumOf { peso[it.value] * (it.key - nm) * (it.key - nm) }
                o = cm - nm * t
                if (t <= 0.01) break
            }
            if (dono.size < 2 || t <= 0.01) continue
            dono = usar(o, t)
            if (dono.size < 2) continue
            val v = dono.values
            val ns = dono.keys.sorted()
            val cheias = v.filter { !borda[it] }.ifEmpty { v.toList() }
            val a = cheias.sumOf { peso[it] * l[it] / t } / cheias.sumOf { peso[it] }
            if (a < LARGURA_MIN || a > LARGURA_MAX) continue
            val faltam = ns.last() - ns.first() + 1 - ns.size
            if (faltam > 0 && (ns.zipWithNext().any { (x, y) -> y - x > FALTAS + 1 } || v.sumOf { peso[it] } < EXPLICA || faltam > ns.size / 2)) continue
            var nota = -PENA * faltam - 0.012 * abs(ln(k)) - 2 * (a - TIPICA) * (a - TIPICA)
            for (q in v) {
                val s = (l[q] / t - a) / a
                nota += peso[q] * (1 - r[q] * r[q] / (ERRO * ERRO) - (if (borda[q]) 0.0 else min(1.0, (if (s < 0) 0.5 else 1.6) * s * s)))
            }
            // listra bem visível no meio e sem número: a grade está errada
            val c0 = v.minOf { c[it] }
            val c1 = v.maxOf { c[it] }
            for (q in 0 until n) if (q !in v && r[q] >= ERRO && bandas[q].forca >= FIRME && c[q] > c0 && c[q] < c1) nota -= peso[q]
            if (faltam > 0) {
                if (comFalta == null || nota > comFalta.nota) comFalta = Grade(nota, k, t, o, a, dono)
            } else if (inteira == null || nota > inteira.nota) inteira = Grade(nota, k, t, o, a, dono)
        }
    }
    return if (comFalta != null && (inteira == null || comFalta.nota > inteira.nota + VANTAGEM)) comFalta else inteira
}

/** Casco convexo dos pontos da área: tapa os buracos deixados pela tinta que sumiu. */
private fun casco(area: IntArray): IntArray {
    val p = ArrayList<IntArray>()
    for (x in 0 until N) {
        val a = (0 until N).firstOrNull { area[it * N + x] != 0 } ?: continue
        val b = (N - 1 downTo 0).first { area[it * N + x] != 0 }
        p.add(intArrayOf(x, a))
        if (b > a) p.add(intArrayOf(x, b))
    }
    fun lado(o: IntArray, a: IntArray, x: Int, y: Int) = (a[0] - o[0]) * (y - o[1]) - (a[1] - o[1]) * (x - o[0])
    fun meio(l: List<IntArray>): List<IntArray> {
        val h = ArrayList<IntArray>()
        for (k in l) {
            while (h.size > 1 && lado(h[h.size - 2], h[h.size - 1], k[0], k[1]) <= 0) h.removeAt(h.size - 1)
            h.add(k)
        }
        return h.dropLast(1)
    }
    val h = meio(p) + meio(p.reversed())
    return IntArray(NN) { i -> if (h.indices.all { lado(h[it], h[(it + 1) % h.size], i % N, i / N) >= 0 }) 1 else 0 }
}

private class Listra(val n: Int, val centro: Double, val tinta: Double, val sumiu: Boolean = false)

/**
 * [rgb]: saída de [reduzir]; [area]: saída do segmentador, maior que 0 onde é faixa. Null se não dá para medir.
 */
fun medirTinta(rgb: FloatArray, area: FloatArray): Tinta? {
    val bruta = IntArray(NN) { if (area[it] > 0) 1 else 0 }
    if (bruta.sum() < 0.08 * NN) return null
    val faixa = maiorPedaco(bruta)
    val brilho = FloatArray(NN) { 255 * min(rgb[it], min(rgb[NN + it], rgb[2 * NN + it])) } // tinta branca é clara nos três canais
    val perto = separarTinta(brilho, faixa)
    val deitada = ajustar(perto, faixa)
    val emPe = ajustar(virar(perto), virar(faixa))
    val vira = emPe.nota > deitada.nota
    val j = if (vira) emPe else deitada
    val w = if (vira) virar(faixa) else faixa
    val claro = if (vira) virar(brilho) else brilho
    val larga = mudar(faixa, 6, 1)
    val tinta = separarTinta(brilho, larga)
    val certa = if (vira) virar(tinta) else tinta
    val atravessado = separarAtravessado(claro, if (vira) virar(larga) else larga)
    val salto = atravessado.salto
    val t = atravessado.t
    for (i in 0 until NN) t[i] = t[i] or certa[i]
    // em que linha do centro cai cada ponto
    val linha = DoubleArray(NN) { it / N + (j.s0 + j.s1 * (it / N - C) / C) * (it % N - C) }

    // lados: em cada altura, onde a área começa e termina
    val andares = List(N / 4) { ArrayList<Int>() }
    for (i in 0 until NN) if (w[i] != 0) andares.getOrNull(floor(linha[i] / 4).toInt())?.add(i)
    fun pontas(q: Double) = andares.filter { it.size >= 60 }.mapNotNull { a ->
        val x = quantil(DoubleArray(a.size) { (a[it] % N).toDouble() }, q)
        val ys = a.filter { abs(it % N - x) < 4 }.map { (it / N).toDouble() }.toDoubleArray()
        if (ys.isEmpty()) null else Ponta(x, quantil(ys, 0.5), sqrt(a.size.toDouble())) // vazio quando a área tem um vão bem na ponta
    }
    val esquerda = pontas(0.02)
    val direita = pontas(0.98)
    if (min(esquerda.size, direita.size) < 5) return null
    val e = beirada(esquerda, -1)
    val d = beirada(direita, 1)

    val alturas = linha.filterIndexed { i, _ -> w[i] != 0 }.toDoubleArray()
    val l0 = quantil(alturas, 0.004)
    val l1 = quantil(alturas, 0.996)
    val limite = mudar(casco(w), 4, 1)
    val dentro = BooleanArray(NN)
    val f = DoubleArray(256)
    val q = DoubleArray(256)
    for (i in 0 until NN) {
        val de = e.em(i / N)
        val ate = d.em(i / N)
        val sobra = 0.03 * (ate - de)
        val l = linha[i]
        if (limite[i] == 0 || i % N < de + sobra || i % N > ate - sobra) continue
        dentro[i] = true
        if (l < l0 || l >= l1) continue
        val k = floor((l - l0) / (l1 - l0) * 256).toInt()
        q[k]++
        f[k] += t[i].toDouble()
    }
    val bandas = acharBandas(f, q)
    val g = (if (bandas.size > 1) numerar(bandas, !vira) else null) ?: return null

    val largura = g.a * g.t
    val u = DoubleArray(NN) {
        val x = (linha[it] - l0) / (l1 - l0)
        if (dentro[it] && x >= -0.08 && x <= 1.08) paraU(x, g.k) else Double.NaN
    }
    val ordem = (0 until NN).filter { !u[it].isNaN() }.sortedBy { u[it] }
    /** Quantos pontos vêm antes de [x]. */
    fun ate(x: Double): Int {
        var a = 0
        var b = ordem.size
        while (a < b) {
            val m = (a + b) / 2
            if (u[ordem[m]] < x) a = m + 1 else b = m
        }
        return a
    }
    /** Pontos do retângulo centrado em [centro], com [parte] da largura da listra. */
    fun pontos(centro: Double, parte: Double, tamanho: Double = largura) = ordem.subList(ate(centro - parte * tamanho / 2), ate(centro + parte * tamanho / 2))
    fun fracao(p: List<Int>) = if (p.isEmpty()) 0.0 else p.sumOf { t[it] }.toDouble() / p.size
    /** Longe demais: a conta não vale. */
    fun fina(p: List<Int>) = p.size < 40 || p.size < FINA * (p.maxOf { it % N } - p.minOf { it % N })
    fun tons(p: List<Int>) = DoubleArray(p.size) { claro[p[it]].toDouble() }
    fun varia(v: DoubleArray) = quantil(v, 0.9) - quantil(v, 0.1)

    // de cada listra vista em relação ao lugar previsto
    val desvio = g.dono.mapValues { (n, b) -> (paraU(bandas[b].de, g.k) + paraU(bandas[b].ate, g.k)) / 2 - (g.o + n * g.t) }.toMutableMap()
    // ao fundo as listras se emendam no perfil: segue a contagem até onde o lugar previsto for mais claro que os vãos dos dois lados
    fun brilhoEm(centro: Double): Double {
        val p = pontos(centro, 0.3, g.t)
        return if (p.size < 12) Double.NaN else p.sumOf { claro[it].toDouble() } / p.size
    }
    val passo = if (g.k > 1) -1 else 1
    var ponta = if (g.k > 1) desvio.keys.min() else desvio.keys.max()
    while (desvio.size < 20) {
        var ganho = 0.0
        var achado = 0.0
        for (i in doubleArrayOf(0.0, -0.08, 0.08, -0.16, 0.16, -0.24, 0.24)) {
            val c = desvio.getValue(ponta) + i * g.t
            val lugar = g.o + (ponta + passo) * g.t + c
            val v = brilhoEm(lugar) / max(brilhoEm(lugar - g.t / 2), brilhoEm(lugar + g.t / 2)) - 1 // sem pontos dá NaN, que não passa
            if (v > ganho + 0.01) {
                ganho = v
                achado = c
            }
        }
        if (ganho < CLARA) break
        ponta += passo
        desvio[ponta] = achado
    }
    val ns = desvio.keys.sorted()
    val listras = ArrayList<Listra>()
    val longe = ArrayList<Listra>()
    for (n in ns.first()..ns.last()) {
        val lugar = g.o + n * g.t
        val visto = desvio[n]
        if (visto != null) {
            // o centro visto escorrega quando a tinta some de um lado: procura em volta o lugar com mais tinta
            val centro = AJUSTES.flatMap { i -> listOf(0.0, 0.25, 0.5, 0.75, 1.0).map { lugar + visto * it + i * g.t } }.maxBy { fracao(pontos(it, 0.85)) }
            val p = pontos(centro, 0.8)
            if (p.size < 12) continue
            if (fina(p)) {
                longe.add(Listra(n, centro, 0.0))
                continue
            }
            // resto fraco de tinta não conta: compara com a tinta boa da própria listra
            val boa = BOA * quantil(DoubleArray(p.size) { salto[p[it]].toDouble() }, 0.9)
            for (i in pontos(centro, 1.0)) if (certa[i] == 0 && salto[i] < boa) t[i] = 0
            listras.add(Listra(n, centro, fracao(p)))
            continue
        }
        // falta uma listra aqui: só conta se houver asfalto no lugar, com o tom dos vãos ao lado, e não um carro ou uma pessoa
        val antes = ns.last { it < n }
        val depois = ns.first { it > n }
        val c = desvio.getValue(antes) + (desvio.getValue(depois) - desvio.getValue(antes)) * (n - antes) / (depois - antes)
        val p = pontos(lugar + c, 0.8)
        if (fina(p)) continue
        val vao = listOf(-0.5, 0.5).flatMap { pontos(lugar + it * g.t + c, 0.8 * (1 - g.a) / g.a) }
        val pintados = listOf(antes, depois).flatMap { pontos(g.o + it * g.t + desvio.getValue(it), 0.7) }.filter { t[it] != 0 }
        if (vao.size < 30 || pintados.size < 10) continue
        val tomDoVao = tons(vao)
        val chao = quantil(tomDoVao, 0.5)
        val contraste = max(8.0, quantil(tons(pintados), 0.5) - chao)
        val tom = tons(p)
        if (abs(quantil(tom, 0.5) - chao) < 0.35 * contraste && varia(tom) < 1.8 * max(6.0, varia(tomDoVao)) && fracao(p) < 0.25) {
            listras.add(Listra(n, lugar + c, 0.0, true))
            continue
        }
        // quase apagada: sobra um resto de tinta, e no que não é tinta se vê o asfalto, com uma ou outra mancha mais clara
        var centro = lugar + c
        var resto = p
        for (i in AJUSTES) pontos(lugar + c + i * g.t, 0.8).let { if (fracao(it) > fracao(resto)) { centro = lugar + c + i * g.t; resto = it } }
        val tinta = fracao(resto)
        if (tinta < RESTO_MINIMO || tinta >= RESTO_MAXIMO) continue
        val nua = tons(resto.filter { t[it] == 0 })
        if (abs(quantil(nua, 0.5) - chao) < 0.35 * contraste && varia(nua) < max(1.8 * max(6.0, varia(tomDoVao)), 0.6 * contraste)) {
            listras.add(Listra(n, centro, tinta))
        }
    }
    while (listras.isNotEmpty() && listras.first().tinta < VAZIA && !listras.first().sumiu) listras.removeAt(0)
    while (listras.isNotEmpty() && listras.last().tinta < VAZIA && !listras.last().sumiu) listras.removeAt(listras.size - 1)
    if (listras.size < 2) return null

    val todas = listras + longe
    val dona = IntArray(NN) { i -> todas.indexOfFirst { u[i] >= it.centro - largura / 2 && u[i] < it.centro + largura / 2 } }
    val mapa = IntArray(NN) {
        val l = dona[it]
        val x = it % N
        when {
            l < 0 -> 0
            (x > 0 && dona[it - 1] != l) || (x < N - 1 && dona[it + 1] != l) || (it >= N && dona[it - N] != l) || (it < NN - N && dona[it + N] != l) -> 3
            l >= listras.size -> 4
            todas[l].sumiu -> 1
            else -> 1 + t[it]
        }
    }
    return Tinta(
        listras.map { it.tinta }.average().toFloat(), listras.minOf { it.tinta }.toFloat(), listras.size, if (vira) virar(mapa) else mapa,
        faltam = listras.count { it.sumiu }, longe = longe.isNotEmpty(),
        grade = GradeFoto(
            vira, j.s0, j.s1, e, d, l0, l1, g.k, g.t, g.a,
            todas.mapIndexed { i, l -> ListraVista(l.n, l.centro, l.tinta.takeIf { i < listras.size }, l.sumiu) },
        ),
    )
}
