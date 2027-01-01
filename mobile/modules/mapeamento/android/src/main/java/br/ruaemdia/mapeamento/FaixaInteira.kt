package br.ruaemdia.mapeamento

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.ln
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sign
import kotlin.math.sqrt

/*
 * Completa a faixa de pedestre de um lado ao outro da rua.
 * A medição do recorte (Tinta.kt) acha as listras que se veem. Aqui as bordas delas, na foto inteira, dão a passagem
 * foto -> rua: t é o número da listra e s vai de uma ponta à outra (0 a 1), as duas frações com o mesmo divisor.
 * A maior listra é o tamanho de todas. Onde falta tinta para chegar nele, ou uma listra inteira, é pintura que falta.
 * Só há listra em cima de rua, e só se diz que uma sumiu se houver tinta mais adiante ou se a faixa já mostrou falha:
 * aí ela segue até o meio-fio do outro lado (a faixa ocupa a pista inteira, CONTRAN, MBST vol. IV, 5.4).
 * O mesmo cálculo está em public/js/faixa-inteira.js: mudou aqui, mude lá.
 */
private const val C = (N - 1) / 2.0
const val LADO_MINIMO = 960 // foto menor que isso é ampliada antes: as medidas em pontos valem para este tamanho
private const val LONGE = 17.0 // px por listra: abaixo disso não se mede
private const val LONGE_SUMIDA = 16.0 // não se diz que falta
private const val LONGE_VISTA = 10.2 // não se olha
private const val RUA = 0.65 // parte da listra que precisa estar sobre asfalto para ela existir do outro lado
private const val NITIDA = 0.06 // quanto a listra é mais clara que os dois lados
private const val VAZIA = 0.2
private const val DIFERENCA = 0.27
private const val PARTE_BOA = 0.45 // fração do contraste da tinta boa que ainda é tinta

private fun quantil(v: DoubleArray, q: Double): Double {
    if (v.isEmpty()) return Double.NaN
    val o = v.sortedArray()
    val p = q * (o.size - 1)
    val i = floor(p).toInt()
    return o[i] + (p - i) * (o[min(i + 1, o.size - 1)] - o[i])
}
private fun quantil(v: List<Double>, q: Double) = quantil(v.toDoubleArray(), q)
private fun mediana(v: DoubleArray) = quantil(v, 0.5)
private fun mediana(v: List<Double>) = quantil(v, 0.5)
private fun passos(a: Double, b: Double, n: Int) = DoubleArray(n) { a + (b - a) * it / (n - 1) }
private fun inteiro(x: Double) = floor(x + 0.5).toInt()
private fun quadrado(x: Double) = x * x

// --- matrizes 3 x 3, em linha
private fun cruz(a: DoubleArray, b: DoubleArray) =
    doubleArrayOf(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
private fun vezes(a: DoubleArray, b: DoubleArray) = DoubleArray(9) {
    val i = it / 3
    val j = it % 3
    a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
}
private fun inversa(m: DoubleArray): DoubleArray {
    val (a, b, c, d, e) = m
    val f = m[5]
    val g = m[6]
    val h = m[7]
    val i = m[8]
    val det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
    val r = doubleArrayOf(e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d)
    return DoubleArray(9) { r[it] / det }
}

/** Sistema linear pequeno, por eliminação com troca de linhas. [m]: n x n em linha. */
private fun resolverSistema(m: DoubleArray, y: DoubleArray): DoubleArray? {
    val n = y.size
    val a = m.copyOf()
    val b = y.copyOf()
    for (c in 0 until n) {
        var p = c
        for (l in c + 1 until n) if (abs(a[l * n + c]) > abs(a[p * n + c])) p = l
        if (abs(a[p * n + c]) < 1e-300) return null
        if (p != c) {
            for (j in 0 until n) { val x = a[c * n + j]; a[c * n + j] = a[p * n + j]; a[p * n + j] = x }
            val x = b[c]; b[c] = b[p]; b[p] = x
        }
        for (l in c + 1 until n) {
            val f = a[l * n + c] / a[c * n + c]
            if (f != 0.0) {
                for (j in c until n) a[l * n + j] -= f * a[c * n + j]
                b[l] -= f * b[c]
            }
        }
    }
    for (c in n - 1 downTo 0) {
        for (j in c + 1 until n) b[c] -= a[c * n + j] * b[j]
        b[c] /= a[c * n + c]
    }
    return b
}

/** Passagem de (s, t) para a foto a partir de pontos conhecidos dos dois lados, por mínimos quadrados. */
private fun homografia(de: List<DoubleArray>, para: List<DoubleArray>, w: Int, h: Int): DoubleArray? {
    val a = DoubleArray(64)
    val y = DoubleArray(8)
    fun somar(l: DoubleArray, v: Double) {
        for (i in 0 until 8) {
            y[i] += l[i] * v
            for (j in 0 until 8) a[i * 8 + j] += l[i] * l[j]
        }
    }
    for (i in de.indices) {
        val (s, t) = de[i]
        val px = para[i][0] / w
        val py = para[i][1] / h
        somar(doubleArrayOf(s, t, 1.0, 0.0, 0.0, 0.0, -s * px, -t * px), px)
        somar(doubleArrayOf(0.0, 0.0, 0.0, s, t, 1.0, -s * py, -t * py), py)
    }
    val r = resolverSistema(a, y) ?: return null
    return doubleArrayOf(r[0] * w, r[1] * w, r[2] * w, r[3] * h, r[4] * h, r[5] * h, r[6], r[7], 1.0)
}

/** Desfoque gaussiano de raio 4 (desvio 1). */
private fun desfocar(v: ByteArray, w: Int, h: Int): FloatArray {
    val g = DoubleArray(9) { exp(-quadrado(it - 4.0) / 2) }
    val total = g.sum()
    val a = FloatArray(w * h)
    val b = FloatArray(w * h)
    fun dobra(i: Int, n: Int) = if (i < 0) -i else if (i >= n) 2 * n - 2 - i else i
    for (y in 0 until h) for (x in 0 until w) {
        var s = 0.0
        if (x > 3 && x < w - 4) for (j in -4..4) s += g[j + 4] * (v[y * w + x + j].toInt() and 255)
        else for (j in -4..4) s += g[j + 4] * (v[y * w + dobra(x + j, w)].toInt() and 255)
        a[y * w + x] = (s / total).toFloat()
    }
    for (y in 0 until h) for (j in -4..4) {
        val l = dobra(y + j, h) * w
        val p = g[j + 4] / total
        for (x in 0 until w) b[y * w + x] = (b[y * w + x] + p * a[l + x]).toFloat()
    }
    return b
}

private fun quadro(v: BooleanArray, largura: Int, altura: Int, r: Int, serve: Boolean): BooleanArray {
    val meio = BooleanArray(v.size)
    val s = BooleanArray(v.size)
    for (y in 0 until altura) for (x in 0 until largura)
        meio[y * largura + x] = if ((max(0, x - r)..min(largura - 1, x + r)).any { v[y * largura + it] != serve }) !serve else serve
    for (y in 0 until altura) for (x in 0 until largura)
        s[y * largura + x] = if ((max(0, y - r)..min(altura - 1, y + r)).any { meio[it * largura + x] != serve }) !serve else serve
    return s
}

/** Uma beirada de listra a procurar: pontos previstos, direção de quem cruza a listra e quantos px vale uma distância entre listras. */
private class Beira(val k: Int, val b: Double, n: Int) {
    val x = DoubleArray(n)
    val y = DoubleArray(n)
    val dx = DoubleArray(n)
    val dy = DoubleArray(n)
    val passo = DoubleArray(n)
}
private class Borda(val k: Int, val b: Double, val x: Double, val y: Double, val passo: Double, val f: Double)
private class Fim(val k: Int, val s: Double, val lado: Int, val x: Double, val y: Double, val cortada: Boolean)
private class Perspectiva(val x: DoubleArray, val b: DoubleArray, val bordas: List<Borda>, val fins: List<Fim>, val custo: Double, val ns: List<Int>)
private class Miolo(val i: IntArray, val s: DoubleArray, val z: DoubleArray, var tem: BooleanArray) {
    val tinta get() = tem.count { it }.toDouble() / tem.size
}

private class Faixa(
    claro: ByteArray, private val w: Int, private val h: Int, grade: GradeFoto, recorte: DoubleArray, alto: Double, private val piso: Piso,
) {
    private val v = desfocar(claro, w, h)
    private val s0 = ArrayList<DoubleArray>() // cantos das listras medidas no recorte: [s, t]
    private val d0 = ArrayList<DoubleArray>() // e o ponto na foto
    private val a0 = grade.a
    var a = a0
    private val meio = (h - alto / 2) / h - 0.5 // centro da lente
    private val foco = w.toDouble() / h // foco (~ largura da foto)
    var ns: List<Int> = emptyList()
    private var fins: List<Fim> = emptyList()
    private var bordas: List<Borda> = emptyList()
    private var base: List<Int> = emptyList()
    private var x = DoubleArray(6)
    private var b = DoubleArray(3)
    private var g = DoubleArray(9) // foto -> (s, t)
    private var m = DoubleArray(9) // (s, t) -> foto
    private var custo = 0.0
    private var longe = 0
    var q: Map<Int, Double> = emptyMap()
    private val colunas by lazy { // soma acumulada de cada coluna, para a média na vertical
        DoubleArray((h + 1) * w).also { c -> for (y in 0 until h) for (x in 0 until w) c[(y + 1) * w + x] = c[y * w + x] + v[y * w + x] }
    }

    init {
        val (x1, y1, x2, y2) = recorte
        for (l in grade.listras) for (meia in doubleArrayOf(-grade.a / 2, grade.a / 2)) {
            val u = l.centro + meia * grade.t
            val altura = grade.l0 + u / (grade.k - (grade.k - 1) * u) * (grade.l1 - grade.l0)
            for ((s, lado) in listOf(grade.e, grade.d).withIndex()) {
                var y = altura
                var x = 0.0
                repeat(20) {
                    x = lado.a * y + lado.b
                    y = (altura - (grade.s0 - grade.s1) * (x - C)) / (1 + grade.s1 * (x - C) / C)
                }
                val px = if (grade.vira) y else x
                val py = if (grade.vira) x else y
                s0.add(doubleArrayOf(s.toDouble(), l.n + meia))
                d0.add(doubleArrayOf(x1 + (px + 0.5) / N * (x2 - x1), y1 + (py + 0.5) / N * (y2 - y1)))
            }
        }
    }

    private fun ler(x: Double, y: Double): Double {
        if (!(x >= 0 && y >= 0 && x <= w - 1 && y <= h - 1)) return -1.0
        val i = min(w - 2, x.toInt())
        val j = min(h - 2, y.toInt())
        val a = x - i
        val b = y - j
        val k = j * w + i
        return (v[k] * (1 - a) + v[k + 1] * a) * (1 - b) + (v[k + w] * (1 - a) + v[k + w + 1] * a) * b
    }
    private fun dentro(x: Double, y: Double, f: Int = 3) = x >= f && x <= w - 1 - f && y >= f && y <= h - 1 - f
    fun foto(s: Double, t: Double): DoubleArray {
        val d = m[6] * s + m[7] * t + m[8]
        return doubleArrayOf((m[0] * s + m[1] * t + m[2]) / d, (m[3] * s + m[4] * t + m[5]) / d)
    }
    /** ponto da foto -> s, t e o divisor */
    private fun chao(x: Double, y: Double): DoubleArray {
        val a = x / w - 0.5
        val b = y / h - 0.5
        val d = g[6] * a + g[7] * b + g[8]
        return doubleArrayOf((g[0] * a + g[1] * b + g[2]) / d, (g[3] * a + g[4] * b + g[5]) / d, d)
    }
    private fun lerEm(s: Double, t: Double): Double {
        val (x, y) = foto(s, t)
        return ler(x, y)
    }
    fun naFrente(k: Double) = m[6] * 0.5 + m[7] * k + 1 > 0.02

    private fun por(x: DoubleArray, b: DoubleArray) {
        this.x = x
        this.b = b
        a = x[5].coerceIn(0.27, 0.6)
        g = doubleArrayOf(b[0], b[1], b[2], x[0], x[1], x[2], x[3], x[4], 1.0)
        val r = inversa(vezes(g, doubleArrayOf(1.0 / w, 0.0, -0.5, 0.0, 1.0 / h, -0.5, 0.0, 0.0, 1.0)))
        m = DoubleArray(9) { r[it] / r[8] }
    }
    private fun estado() = Perspectiva(x, b, bordas, fins, custo, ns)
    private fun voltar(p: Perspectiva) {
        bordas = p.bordas
        fins = p.fins
        custo = p.custo
        ns = p.ns
        por(p.x, p.b)
    }

    /** Beiradas de partida, das listras já medidas no recorte. */
    private fun retas(ns: List<Int>, n: Int = 40): List<Beira> = ns.flatMap { k ->
        val lados = intArrayOf(-1, 1).map { l -> d0.filterIndexed { i, _ -> abs(s0[i][1] - k - l * a0 / 2) < 1e-6 } }
        val r = intArrayOf(-1, 1).map { Beira(k, it * a0 / 2, n) }
        for (i in 0 until n) {
            val u = (i + 0.5) / n
            val p = lados.map { (o, f) -> doubleArrayOf(o[0] + (f[0] - o[0]) * u, o[1] + (f[1] - o[1]) * u) }
            val dx = p[1][0] - p[0][0]
            val dy = p[1][1] - p[0][1]
            val c = hypot(dx, dy)
            r.forEachIndexed { j, q ->
                q.x[i] = p[j][0]
                q.y[i] = p[j][1]
                q.dx[i] = dx / c
                q.dy[i] = dy / c
                q.passo[i] = c / a0
            }
        }
        r
    }
    private fun previstas(ns: List<Int>, n: Int = 40): List<Beira> = ns.flatMap { k ->
        doubleArrayOf(-a / 2, a / 2).map { b ->
            Beira(k, b, n).also { q ->
                for (i in 0 until n) {
                    val u = (i + 0.5) / n
                    val (x, y) = foto(u, k + b)
                    val (x2, y2) = foto(u, k + b + 0.05)
                    val c = hypot(x2 - x, y2 - y)
                    q.x[i] = x
                    q.y[i] = y
                    q.dx[i] = (x2 - x) / (c + 1e-9)
                    q.dy[i] = (y2 - y) / (c + 1e-9)
                    q.passo[i] = c / 0.05
                }
            }
        }
    }
    fun tamanho(k: Int) = mediana(previstas(listOf(k))[0].passo)

    /** Onde a beirada de cada listra aparece de verdade: o maior salto de claro para escuro perto do lugar previsto. */
    private fun acharBordas(r: List<Beira>, alcance: (Int) -> Double): List<Borda> {
        val pontos = 41
        val vao = 4
        val saida = ArrayList<Borda>()
        fun desloca(j: Int) = -1 + 2.0 * j / (pontos - 1)
        val z = DoubleArray(pontos)
        val f = DoubleArray(pontos)
        for (o in r) {
            val n = o.passo.size
            val al = alcance(o.k)
            val sinal = -sign(o.b)
            val cru = DoubleArray(n * pontos)
            val ok = BooleanArray(n)
            for (i in 0 until n) {
                ok[i] = dentro(o.x[i], o.y[i]) && o.passo[i] > 5
                for (j in 0 until pontos) {
                    val e = desloca(j) * al * o.passo[i]
                    val c = ler(o.x[i] + o.dx[i] * e, o.y[i] + o.dy[i] * e)
                    cru[i * pontos + j] = c
                    if (c < 0) ok[i] = false
                }
            }
            for (i in 0 until n) {
                if (!ok[i]) continue
                val antes = max(0, i - 1) * pontos
                val depois = min(n - 1, i + 1) * pontos
                for (j in 0 until pontos) z[j] = (cru[antes + j] + cru[i * pontos + j] + cru[depois + j]) / 3
                val luz = mediana(z) + 8
                var topo = -9.0
                var melhor = vao
                var maior = Double.NEGATIVE_INFINITY
                for (j in vao until pontos - vao) {
                    f[j] = sinal * (z[j + vao] - z[j - vao]) / luz
                    topo = max(topo, f[j])
                }
                for (j in vao until pontos - vao) {
                    val nota = f[j] - 0.1 * abs(desloca(j)) * max(topo, 0.0)
                    if (nota > maior) {
                        maior = nota
                        melhor = j
                    }
                }
                if (maior <= 0.1) continue
                val e = desloca(melhor) * al * o.passo[i]
                saida.add(Borda(o.k, o.b, o.x[i] + o.dx[i] * e, o.y[i] + o.dy[i] * e, o.passo[i], maior))
            }
        }
        return saida
    }

    /** Onde cada listra começa e termina, em três alturas dela. cortada: a tinta vai até a beira da foto. */
    private fun pontas(ns: List<Int>): List<Fim> {
        val n = 301
        val u = passos(-1.0, 2.0, n)
        val saida = ArrayList<Fim>()
        for (k in ns) {
            val vz = DoubleArray(n) { (lerEm(u[it], k - 0.5) + lerEm(u[it], k + 0.5)) / 2 }
            val achadas = ArrayList<Fim>()
            for (alt in doubleArrayOf(-0.28, 0.0, 0.28)) {
                val t = k + alt * a
                val bruto = DoubleArray(n)
                val ok = BooleanArray(n)
                val p = Array(n) { foto(u[it], t) }
                for (i in 0 until n) {
                    val c = (lerEm(u[i], t - 0.1 * a) + lerEm(u[i], t) + lerEm(u[i], t + 0.1 * a)) / 3
                    ok[i] = dentro(p[i][0], p[i][1]) && c > 0 && vz[i] > 0
                    if (ok[i]) bruto[i] = (c - vz[i]) / (vz[i] + 8)
                }
                val z = DoubleArray(n) { i -> (-2..2).sumOf { bruto.getOrElse(i + it) { 0.0 } } / 5 }
                val visto = z.filterIndexed { i, _ -> ok[i] }
                val alto = if (visto.size > 30) quantil(visto, 0.7) else 0.0
                if (alto < 0.12) continue
                // pedaços de tinta; falha no meio é desgaste, mas só junta se o vão for menor que os pedaços
                val todos = ArrayList<IntArray>()
                for (i in 0 until n) if (z[i] > 0.45 * alto) {
                    val o = todos.lastOrNull()
                    if (o != null && i - o[1] <= 4) {
                        o[1] = i
                        o[2]++
                    } else todos.add(intArrayOf(i, i, 1))
                }
                val partes = todos.filter { it[2] >= 8 }
                if (partes.isEmpty()) continue
                val maior = partes.indices.maxBy { partes[it][2] }
                var de = partes[maior][0]
                var ate = partes[maior][1]
                for (o in partes.drop(maior + 1)) if (o[0] - ate < min(25, 2 * o[2])) ate = o[1]
                for (o in partes.take(maior).reversed()) if (de - o[1] < min(25, 2 * o[2])) de = o[0]
                for ((i, lado) in listOf(de to 0, ate to 1)) {
                    val viz = i + if (lado == 1) 6 else -6
                    achadas.add(Fim(k, u[i], lado, p[i][0], p[i][1], !(viz in 0 until n && ok[viz])))
                }
            }
            // em cada lado da listra vale a altura em que a tinta vai mais longe: nas outras, a ponta foi comida
            for (lado in 0..1) {
                val r = achadas.filter { it.lado == lado }
                fun fora(o: Fim) = if (lado == 1) o.s else -o.s
                val maior = r.maxOfOrNull(::fora) ?: continue
                saida.addAll(r.filter { fora(it) > maior - 0.05 })
            }
        }
        return saida
    }

    private class Apoio(val p: DoubleArray, val y: Double, val w: Double, val s: Double)

    /** Os lados da faixa, com a perspectiva [x]. Presos às pontas vistas (a mais de fora manda) e ao ângulo reto entre listra e travessia, pela lente da câmera. */
    private fun largo(x: DoubleArray, de: DoubleArray): DoubleArray {
        var b = de
        val l = ArrayList<Apoio>()
        fun juntar(px: Double, py: Double, s: Double, peso: Double) {
            val p = doubleArrayOf(px / w - 0.5, py / h - 0.5, 1.0)
            l.add(Apoio(p, s * (p[0] * x[3] + p[1] * x[4] + 1), peso, s))
        }
        d0.forEachIndexed { i, (px, py) -> if (inteiro(s0[i][1]) in base) juntar(px, py, s0[i][0], if (px < 0.035 * w || px > 0.965 * w) 0.03 else 0.12) }
        val n0 = l.size
        for (e in fins) if (!e.cortada) juntar(e.x, e.y, e.lado.toDouble(), 1.0)
        // ponto de fuga dos lados: no horizonte (divisor zero), a 90 graus do das listras
        val hz = doubleArrayOf(x[3], x[4], 1.0)
        val vs = cruz(doubleArrayOf(x[0], x[1], x[2]), hz)
        val f = foco
        val c = meio
        val vt = cruz(doubleArrayOf(vs[0], (vs[1] - c * vs[2]) / (f * f), -c * (vs[1] - c * vs[2]) / (f * f) + vs[2]), hz)
        val norma = sqrt(vt.sumOf { it * it }) + 1e-12
        for (i in 0..2) vt[i] /= norma
        repeat(30) {
            val a = DoubleArray(9)
            val y = DoubleArray(3)
            fun somar(p: DoubleArray, v: Double, peso: Double) {
                for (i in 0..2) {
                    y[i] += peso * p[i] * v
                    for (j in 0..2) a[i * 3 + j] += peso * p[i] * p[j]
                }
            }
            l.forEachIndexed { i, o ->
                val r = o.p[0] * b[0] + o.p[1] * b[1] + b[2] - o.y
                somar(o.p, o.y, if (i < n0) o.w else o.w * (if ((if (o.s == 0.0) -r else r) > 0) 1.0 else 0.15) / sqrt(1 + quadrado(r / 0.03)))
            }
            somar(vt, 0.0, 1.0)
            b = resolverSistema(a, y) ?: b
        }
        return b
    }

    private class Ajustada(val x: DoubleArray, val custo: Double)

    /** Ajusta a perspectiva às bordas. Beirada roída fica para dentro da listra: pesa menos que a que passa. [preso]: horizonte fixo. [nova]: listra recém-achada, que precisa conseguir puxar a conta. */
    private fun resolver(bordas: List<Borda>, x0: DoubleArray, preso: Double? = null, nova: Int? = null): Ajustada {
        val n = bordas.size
        val f2 = quadrado(if (nova == null) 0.5 else 5.0)
        val livres = if (preso == null) intArrayOf(0, 1, 2, 3, 4, 5) else intArrayOf(0, 1, 2, 3, 5)
        val lado = livres.size
        val px = DoubleArray(n) { bordas[it].x / w - 0.5 }
        val py = DoubleArray(n) { bordas[it].y / h - 0.5 }
        val sinal = DoubleArray(n) { sign(bordas[it].b) }
        val peso = DoubleArray(n) { val q = bordas[it]; q.passo * sqrt(min(q.f, 0.6)) * (if (nova == q.k) 2 else 1) / (1 + 0.03 * q.passo) }
        fun custoDe(x: DoubleArray): Double {
            var c = f2 * ln(1 + quadrado((x[5] - 0.47) * 6) / f2)
            for (i in 0 until n) {
                var r = (px[i] * x[0] + py[i] * x[1] + x[2]) / (px[i] * x[3] + py[i] * x[4] + 1) - bordas[i].k - sinal[i] * x[5] / 2
                r *= peso[i] * (if (sinal[i] * r < 0) 0.3 else 1.0)
                c += f2 * ln(1 + r * r / f2)
            }
            return c / 2
        }
        var x = x0.copyOf()
        var amorte = 1e-3
        if (preso != null) x[4] = preso
        var custo = custoDe(x)
        val jac = DoubleArray(6)
        for (vez in 0 until 60) {
            val a = DoubleArray(lado * lado)
            val y = DoubleArray(lado)
            fun somar(r: Double, w: Double) {
                for (i in 0 until lado) {
                    val ja = jac[livres[i]]
                    y[i] -= w * ja * r
                    for (j in 0..i) a[i * lado + j] += w * ja * jac[livres[j]]
                }
            }
            for (i in 0 until n) {
                val d = px[i] * x[3] + py[i] * x[4] + 1
                val t = (px[i] * x[0] + py[i] * x[1] + x[2]) / d
                var r = t - bordas[i].k - sinal[i] * x[5] / 2
                val e = peso[i] * (if (sinal[i] * r < 0) 0.3 else 1.0)
                r *= e
                jac[0] = e * px[i] / d
                jac[1] = e * py[i] / d
                jac[2] = e / d
                jac[3] = -e * t * px[i] / d
                jac[4] = -e * t * py[i] / d
                jac[5] = -e * sinal[i] / 2
                somar(r, 1 / (1 + r * r / f2))
            }
            jac.fill(0.0)
            jac[5] = 6.0
            val r5 = (x[5] - 0.47) * 6
            somar(r5, 1 / (1 + r5 * r5 / f2))
            for (i in 0 until lado) for (j in i + 1 until lado) a[i * lado + j] = a[j * lado + i]
            var andou = false
            var ganho = 0.0
            for (tenta in 0 until 12) {
                val q = a.copyOf()
                for (i in 0 until lado) q[i * lado + i] += amorte * (a[i * lado + i] + 1e-12)
                val d = resolverSistema(q, y)
                if (d != null) {
                    val nx = x.copyOf()
                    livres.forEachIndexed { i, l -> nx[l] += d[i] }
                    val c = custoDe(nx)
                    if (c < custo) {
                        ganho = custo - c
                        x = nx
                        custo = c
                        amorte = max(1e-9, amorte / 5)
                        andou = true
                        break
                    }
                }
                amorte *= 4
            }
            if (!andou || ganho < 1e-9 * (custo + 1e-12)) break
        }
        return Ajustada(x, 2 * custo / n)
    }

    private fun ajustar(ns: List<Int>, voltas: Int = 4, comeco: Boolean = false, nova: Int? = null, alcance: (Int) -> Double = { 0.2 }): Boolean {
        if (comeco) {
            val i = s0.indices.filter { inteiro(s0[it][1]) in ns }
            val p = homografia(i.map { s0[it] }, i.map { d0[it] }, w, h) ?: return false
            val r = inversa(vezes(doubleArrayOf(1.0 / w, 0.0, -0.5, 0.0, 1.0 / h, -0.5, 0.0, 0.0, 1.0), p))
            val q = DoubleArray(9) { r[it] / r[8] }
            base = ns.toList()
            fins = emptyList()
            por(doubleArrayOf(q[3], q[4], q[5], q[6], q[7], a0), doubleArrayOf(q[0], q[1], q[2]))
        }
        for (it in 0 until voltas) {
            val primeira = comeco && it == 0
            val achadas = acharBordas(if (primeira) retas(ns) else previstas(ns), if (primeira) { _ -> 0.25 } else if (it == 0) alcance else { _ -> 0.18 })
            if (achadas.size < 20) return false
            val r = resolver(achadas, x, null, if (it == 0) nova else null)
            custo = r.custo
            por(r.x, b)
            fins = pontas(ns)
            por(r.x, largo(r.x, b))
            bordas = achadas
        }
        return true
    }

    /** Quanto da listra k tem as duas beiradas perto de onde a conta prevê (0 a 1), entre os pontos que aparecem na foto; e o desvio. */
    fun certas(k: Int, alcance: Double = 0.3): Pair<Double, Double> {
        val r = previstas(listOf(k))
        val achadas = acharBordas(r) { alcance }
        val vistos = r.map { o -> o.passo.indices.count { dentro(o.x[it], o.y[it]) } }
        if (vistos.min() < 8 || achadas.size < 6) return 0.0 to 0.0
        val d = achadas.map { chao(it.x, it.y)[1] - k - sign(it.b) * a / 2 }
        var melhor = 0.0 to 0.0
        for (i in 0..10) {
            val m = -0.4 + 0.08 * i
            if (abs(m) > alcance - 0.05 + 1e-9) continue
            val f = intArrayOf(-1, 1).mapIndexed { j, g -> achadas.indices.count { sign(achadas[it].b).toInt() == g && abs(d[it] - m) < 0.08 }.toDouble() / vistos[j] }
            val nota = if (f.min() > 0.15) (f[0] + f[1]) / 2 else 0.0
            if (nota - 0.1 * abs(m) > melhor.first) melhor = nota to m
        }
        return melhor
    }

    /** Parte da listra k, no que aparece na foto, que está em cima de rua; e a parte que aparece. */
    fun naRua(k: Double): Pair<Double, Double> {
        var vistos = 0
        var rua = 0
        for (s in passos(0.03, 0.97, 30)) for (t in passos(-0.5, 0.5, 7)) {
            val (x, y) = foto(s, k + t * a)
            if (!dentro(x, y, 1)) continue
            vistos++
            if (piso.rua(x, y)) rua++
        }
        return (if (vistos > 10) rua.toDouble() / vistos else 0.0) to vistos / 210.0
    }

    private class Candidata(val combina: Double, val dc: Double, val x: DoubleArray, val nota: Double)

    /** Entre as perspectivas que servem às listras boas, as que combinam com os restos de tinta do outro lado da rua. */
    private fun guiar(): List<Pair<DoubleArray, DoubleArray>> {
        val x0 = x
        val b0 = b
        val k0 = ns.min()
        val q = DoubleArray((h / 2 + 1) * (w / 2 + 1) * 4) // em linha: x, y, claro em relação à vizinhança, peso
        var n = 0
        for (y in 0 until h step 2) for (x in 0 until w step 2) {
            val (s, t, d) = chao(x.toDouble(), y.toDouble())
            if (!(s > -0.05 && s < 1.05 && t < k0 - 0.3 && d > 0) || !piso.rua(x.toDouble(), y.toDouble())) continue
            val passo = 1 / max(abs(chao(x.toDouble(), y + 1.0)[1] - t), 1e-4)
            if (passo <= 7 || passo >= 400) continue
            val r = floor(2.0.pow(floor(log2(passo) * 2 + 0.5) / 2) * 0.55).toInt() or 1
            val de = max(0, y - r)
            val ate = min(h, y + r + 1)
            val f = (colunas[ate * w + x] - colunas[de * w + x]) / (ate - de)
            q[n++] = x.toDouble() / w - 0.5
            q[n++] = y.toDouble() / h - 0.5
            q[n++] = ((v[y * w + x] - f) / (f + 8)).coerceIn(-0.25, 0.25)
            q[n++] = 1 / passo
        }
        if (n < 4 * 300) return emptyList()
        var total = 0.0
        var mz = 0.0
        var zz = 0.0
        for (i in 0 until n step 4) {
            total += q[i + 3]
            mz += q[i + 3] * q[i + 2]
        }
        mz /= total
        for (i in 0 until n step 4) zz += q[i + 3] * quadrado(q[i + 2] - mz)
        val marca = DoubleArray(n / 4)
        val l = ArrayList<Candidata>()
        for (lado in intArrayOf(-1, 1)) {
            var x = x0
            for (passo in (if (lado < 0) 0 else 1)..32) {
                val dc = lado * 0.0125 * passo
                val r = resolver(bordas, x, x0[4] + dc)
                x = r.x
                if (r.custo > custo * 1.6 + 0.02 || !(x[5] > 0.3 && x[5] < 0.6)) continue
                var mw = 0.0
                for (i in 0 until n step 4) {
                    val t = (q[i] * x[0] + q[i + 1] * x[1] + x[2]) / (q[i] * x[3] + q[i + 1] * x[4] + 1)
                    marca[i / 4] = ((x[5] / 2 - abs(t - floor(t + 0.5))) / 0.08).coerceIn(-1.0, 1.0)
                    mw += q[i + 3] * marca[i / 4]
                }
                mw /= total
                var ww = 0.0
                var wz = 0.0
                for (i in 0 until n step 4) {
                    val d = marca[i / 4] - mw
                    ww += q[i + 3] * d * d
                    wz += q[i + 3] * d * (q[i + 2] - mz)
                }
                val combina = wz / total / sqrt(ww / total * (zz / total) + 1e-9)
                l.add(Candidata(combina, dc, x, combina - 0.15 * (r.custo / max(custo, 1e-6) - 1)))
            }
        }
        val c = ArrayList<Candidata>() // até 8 perspectivas diferentes, as que mais combinam
        for (o in l.sortedByDescending { it.nota }) {
            if (o.combina > 0.12 && o.nota > 0.08 && c.all { abs(it.dc - o.dc) > 0.03 }) c.add(o)
            if (c.size == 8) break
        }
        return c.map { it.x to largo(it.x, b0) }
    }

    /** Claro da listra k em relação aos vãos dos dois lados, ponto a ponto, só no que aparece na foto. */
    fun forca(k: Int): List<Double> {
        val z = ArrayList<Double>()
        for (s in passos(0.02, 0.98, 80)) {
            val lados = doubleArrayOf(-0.5, 0.5).map { m -> passos(-0.3, 0.3, 5).map { lerEm(s, k + m + it * (1 - a)) } }
                .filter { g -> g.all { it >= 0 } }.map(::mediana)
            if (lados.isEmpty()) continue
            val chao = lados.average()
            for (t in passos(-0.42, 0.42, 9)) {
                val (x, y) = foto(s, k + t * a)
                if (dentro(x, y, 1)) z.add((ler(x, y) - chao) / (chao + 8))
            }
        }
        return z
    }

    /** A primeira marca de tinta depois das listras achadas tem que ter a grossura delas e cair num lugar de listra (+1). Grossa demais (-1): perspectiva errada. */
    private fun igual(): Int {
        var k0 = ns.maxBy { tamanho(it) }
        while (k0 - 1 in ns) k0-- // última listra do grupo de perto, sem falha no meio
        val ts = ArrayList<Double>()
        val claros = ArrayList<Double>()
        for (i in 0 until 160) {
            val t = k0 - 0.6 - 0.04 * i
            if (!naFrente(t)) break
            val vistos = ArrayList<Double>()
            val larguras = ArrayList<Double>()
            var rua = 0
            for (s in passos(0.03, 0.97, 50)) {
                val p = foto(s, t)
                val o = foto(s, t + 1)
                larguras.add(hypot(o[0] - p[0], o[1] - p[1]))
                if (dentro(p[0], p[1], 1)) {
                    vistos.add(ler(p[0], p[1]))
                    if (piso.rua(p[0], p[1])) rua++
                }
            }
            if (vistos.size < 12 || rua.toDouble() / vistos.size < 0.6 || mediana(larguras) < 14) break
            ts.add(t)
            claros.add(mediana(vistos))
        }
        if (ts.size < 20) return 0
        val ch = quantil(claros, 0.3)
        val alto = mediana(forca(ns.maxBy { certas(it, 0.15).first }))
        val r = claros.map { (it - ch) / (ch + 8) }
        var i = 0
        while (i < ts.size) {
            if (r[i] < 0.4 * alto) {
                i++
                continue
            }
            var j = i
            var topo = r[i]
            while (j + 1 < ts.size && r[j + 1] > 0.5 * topo) topo = max(topo, r[++j])
            val p = (i..j).first { r[it] == topo }
            var de = p
            while (de > 0 && r[de - 1] > 0.5 * r[p]) de--
            val grossura = (j - de + 1) * 0.04
            i = j + 1
            if (grossura < 0.15) continue
            if (j >= ts.size - 1 || de == 0) return 0 // cortada pelo fim da rua: não dá para medir
            val centro = (ts[de] + ts[j]) / 2
            longe = inteiro(centro)
            return if (grossura > 1.3 * a) -1 else if (grossura > 0.5 * a && abs(centro - longe) < 0.25) 1 else 0
        }
        return 0
    }

    /** Acerta a perspectiva pela listra k, do outro lado da rua, e a põe na conta. */
    private fun afinar(k: Int) {
        val x0 = x
        val b0 = b
        var melhor: Pair<Double, DoubleArray>? = null
        for (i in -6..6) {
            val r = resolver(bordas, x0, x0[4] + 0.004 * i)
            por(r.x, b0)
            val (v, m) = certas(k, 0.3)
            val nota = v - 2 * abs(m)
            if (v >= 0.5 && (melhor == null || nota > melhor.first)) melhor = nota to r.x
        }
        if (melhor == null || melhor.first < 0.3) {
            por(x0, b0)
            return
        }
        por(melhor.second, largo(melhor.second, b0))
        ns = (ns + k).sorted()
    }

    /** Avança uma listra por vez, para os dois lados, refazendo a conta a cada uma confirmada. */
    private fun avancar() {
        for (passo in intArrayOf(-1, 1)) {
            var k = if (passo > 0) ns.max() else ns.min()
            var falhas = 0
            while (falhas < (if (passo < 0) 3 else 2) && ns.size < 22) {
                k += passo
                if (k in ns) continue
                if (tamanho(k) < 8 || !naFrente(k.toDouble())) break
                if (naRua(k.toDouble()).first < 0.6) break // acabou a rua: barro, calçada ou meio-fio
                val (v, m) = certas(k, 0.45)
                if (v < (if (abs(m) < 0.17) 0.35 else 0.6)) {
                    falhas++
                    continue
                }
                val antes = estado()
                val mais = (ns + k).sorted()
                val serve = ajustar(mais, voltas = 3, nova = k) { if (it == k) abs(m) + 0.12 else 0.18 }
                if (!serve || certas(k, 0.2).first < 0.3 || custo > 2.5 * antes.custo + 0.05) {
                    voltar(antes)
                    falhas++
                    continue
                }
                falhas = 0
                ns = mais
            }
        }
    }

    /** Começa pelas listras de perto, as mais nítidas, e leva até o fim cada perspectiva possível; fica a que mais explica. */
    fun crescer(): Boolean {
        val tam = ns.associateWith { mediana(retas(listOf(it))[0].passo) }
        val o = ns.sortedByDescending { tam.getValue(it) }
        var melhor: Triple<Double, Perspectiva, Map<Int, Double>>? = null
        for (c in listOf(o.take(3), o.take(4), o.take(5), o.drop(1).take(3), o).map { it.sorted() }.distinct()) {
            if (c.size < 2 || !ajustar(c, comeco = true)) continue
            ns = c
            avancar()
            val g0 = estado()
            for (r in listOf(null) + guiar()) {
                voltar(g0)
                if (r != null) {
                    por(r.first, r.second)
                    avancar()
                }
                var igual = igual()
                val (v, m) = if (igual < 0) certas(longe, 0.45) else 0.0 to 0.0
                if (v >= 0.7 && abs(m) < 0.1) igual = 1 // as duas beiradas estão no lugar: o borrão é que engrossou a marca
                if (igual > 0 && longe !in ns) afinar(longe)
                val q = ns.associateWith { certas(it, 0.15).first }
                val vazias = ns.max() - ns.min() + 1 - ns.size
                val nota = q.values.sum() - 0.2 * vazias - (if (a > 0.3 && a < 0.6) 0.0 else 1.5) + igual
                if (melhor == null || nota > melhor.first) melhor = Triple(nota, estado(), q)
            }
        }
        val m = melhor ?: return false
        voltar(m.second)
        q = m.third
        return true
    }

    /** A maior listra é o modelo de todas: de onde até onde ela vai e quanto ocupa do espaço, na medida da rua. */
    fun igualar() {
        val naRua = fins.map { chao(it.x, it.y)[0] }
        val fim = intArrayOf(0, 1).map { lado ->
            val sinal = if (lado == 1) 1 else -1
            val v = ns.mapNotNull { k ->
                naRua.filterIndexed { i, _ -> fins[i].k == k && fins[i].lado == lado }.takeIf { it.isNotEmpty() }?.let { sinal * mediana(it) }
            }.sortedDescending()
            if (v.isEmpty()) lado.toDouble() else sinal * (if (v.size > 1 && v[0] - v[1] > 0.12) v[1] else v[0])
        }
        val t = bordas.map { chao(it.x, it.y)[1] }
        val larguras = ns.mapNotNull { k ->
            val minhas = bordas.indices.filter { bordas[it].k == k }
            val cima = minhas.filter { bordas[it].b < 0 }
            val baixo = minhas.filter { bordas[it].b >= 0 }
            if (min(cima.size, baixo.size) >= 15 && mediana(cima.map { bordas[it].passo }) > 50) quantil(baixo.map { t[it] }, 0.6) - quantil(cima.map { t[it] }, 0.4) else null
        }.sortedDescending()
        val nx = x.copyOf()
        nx[5] = if (larguras.isEmpty()) a else (if (larguras.size > 1 && larguras[0] - larguras[1] > 0.08) larguras[1] else larguras[0]).coerceIn(0.27, 0.6)
        por(nx, lados(min(fim[0], 0.05), max(fim[1], 0.95)))
    }
    private fun lados(s0: Double, s1: Double) = doubleArrayOf(x[3], x[4], 1.0).let { d -> DoubleArray(3) { (b[it] - s0 * d[it]) / (s1 - s0) } }

    /** Quanto da largura tem tinta em qualquer altura do espaço da listra k: se há tinta ali, não se diz que ela sumiu. */
    fun coberta(k: Double, c0: Double): Double {
        val alturas = passos(-0.5, 0.5, 21)
        val cheias = DoubleArray(21)
        var n = 0
        for (s in passos(0.03, 0.97, 60)) {
            val v = DoubleArray(21) { lerEm(s, k + alturas[it]) }
            if (v.any { it < 0 }) continue
            val ch = quantil(v, 0.2)
            n++
            for (i in v.indices) if ((v[i] - ch) / (ch + 8) > PARTE_BOA * c0) cheias[i]++
        }
        if (n < 12) return 1.0
        return cheias.indices.maxOf { (cheias[it] + cheias.getOrElse(it - 1) { 0.0 } + cheias.getOrElse(it + 1) { 0.0 }) / 3 / n }
    }

    /**
     * Pontos da foto dentro da listra k e quais têm tinta, comparados com a tinta boa da própria listra.
     * Nulo se não há o que medir. Carro na frente não conta.
     */
    fun pontos(k: Double): Miolo? {
        val meia = a / 2
        val cantos = listOf(foto(0.0, k - meia), foto(1.0, k - meia), foto(1.0, k + meia), foto(0.0, k + meia))
        val x0 = max(0.0, floor(cantos.minOf { it[0] })).toInt()
        val x1 = min(w - 1.0, ceil(cantos.maxOf { it[0] })).toInt()
        val y0 = max(0.0, floor(cantos.minOf { it[1] })).toInt()
        val y1 = min(h - 1.0, ceil(cantos.maxOf { it[1] })).toInt()
        if (x1 <= x0 || y1 <= y0) return null
        val idx = IntArray((x1 - x0 + 1) * (y1 - y0 + 1))
        val ao = DoubleArray(idx.size)
        var n = 0
        var total = 0
        for (y in y0..y1) for (x in x0..x1) {
            val (s, t, d) = chao(x.toDouble(), y.toDouble())
            if (!(d > 0 && s >= 0 && s <= 1 && abs(t - k) <= meia)) continue
            total++
            if (piso.livre(x.toDouble(), y.toDouble())) {
                idx[n] = y * w + x
                ao[n++] = s
            }
        }
        if (n < max(30.0, 0.4 * total)) return null
        // chão: o asfalto encostado na listra, do lado mais escuro (no meio do vão pode haver meio-fio claro ou reflexo de farol)
        val partes = 64
        val longe = passos(meia + 0.07, 0.42, 4)
        val g = passos(0.0, 1.0, partes).map { s ->
            intArrayOf(-1, 1).map { l -> longe.map { lerEm(s, k + l * it) }.filter { it >= 0 } }.filter { it.isNotEmpty() }.minOfOrNull(::mediana) ?: Double.NaN
        }.toDoubleArray()
        val bons = g.indices.filter { g[it] >= 0 }
        if (bons.size < 5) return null
        var j = 0
        for (i in 0 until partes) { // onde não aparece, vale o vizinho
            if (g[i] >= 0) continue
            while (j < bons.size - 1 && bons[j + 1] < i) j++
            val a = bons[j]
            val b = bons[min(j + 1, bons.size - 1)]
            g[i] = if (i < a || a == b) g[a] else if (i > b) g[b] else g[a] + (g[b] - g[a]) * (i - a) / (b - a)
        }
        fun dobra(i: Int) = if (i < 0) -i else if (i >= partes) 2 * partes - 2 - i else i
        val liso = DoubleArray(partes) { i -> (-4..4).sumOf { g[dobra(i + it)] } / 9 }
        fun entre(lista: DoubleArray, p: Double): Double {
            val q = p.coerceIn(0.0, lista.size - 1.0)
            val i = min(lista.size - 2, floor(q).toInt())
            return lista[i] + (q - i) * (lista[i + 1] - lista[i])
        }
        val z = DoubleArray(n) {
            val ch = entre(liso, ao[it] * (partes - 1))
            (v[idx[it]] - ch) / (ch + 8)
        }
        val alto = quantil(z, 0.9)
        val cela = List(12) { ArrayList<Double>() }
        for (i in 0 until n) cela[min(11, floor(ao[i] * 12).toInt())].add(z[i])
        val local = cela.map { if (it.size > 20) quantil(it, 0.85) else alto }
        val suave = DoubleArray(12) { ((local.getOrElse(it - 1) { _ -> local[it] }) + local[it] + (local.getOrElse(it + 1) { _ -> local[it] })) / 3 }

        // bem mais escuro que o chão: carro na frente
        val largura = x1 - x0 + 17
        val altura = y1 - y0 + 17
        fun lugar(i: Int) = (i / w - y0 + 8) * largura + i % w - x0 + 8
        var escuro = BooleanArray(largura * altura)
        for (i in 0 until n) if (z[i] < -0.4) escuro[lugar(idx[i])] = true
        if (escuro.any { it }) escuro = quadro(quadro(escuro, largura, altura, 1, true), largura, altura, 8, false) // abre com raio 1 e cresce 7
        val fica = (0 until n).filter { !escuro[lugar(idx[it])] }.toIntArray()
        if (fica.size < 0.4 * n) return null
        return Miolo(
            IntArray(fica.size) { idx[fica[it]] }, DoubleArray(fica.size) { ao[fica[it]] }, DoubleArray(fica.size) { z[fica[it]] },
            BooleanArray(fica.size) { o -> val i = fica[o]; z[i] > max(0.5 * entre(suave, ao[i] * 12 - 0.5).coerceIn(min(0.4 * alto, alto), max(0.4 * alto, alto)), 0.12) },
        )
    }

    /** O modelo só vai até onde alguma listra vista tem tinta: uma bem nítida, ou duas concordando. */
    fun aparar(ks: List<Int>) {
        val partes = 40
        val l = ks.mapNotNull { k ->
            val r = pontos(k.toDouble()) ?: return@mapNotNull null
            val n = DoubleArray(partes)
            val t = DoubleArray(partes)
            for (j in r.s.indices) {
                val q = min(partes - 1, floor(r.s[j] * partes).toInt())
                n[q]++
                if (r.tem[j]) t[q]++
            }
            ((q[k] ?: 0.0) >= 0.9) to DoubleArray(partes) { if (n[it] > 8) t[it] / n[it] else 0.0 }
        }
        if (l.isEmpty()) return
        val vale = BooleanArray(partes) { i -> l.any { it.first && it.second[i] > 0.7 } || l.count { it.second[i] > 0.45 } > 1 }
        val bons = vale.indices.filter { vale[it] && (vale.getOrElse(it - 1) { false } || vale.getOrElse(it + 1) { false }) }
        if (bons.size < 15) return
        val de = bons.first().toDouble() / partes
        val ate = (bons.last() + 1.0) / partes
        if (de >= 0.03 || ate <= 0.97) por(x, lados(de, ate))
    }

    /** Claro da listra n, no lugar em que a medição do recorte a viu, em relação ao chão logo acima e logo abaixo. */
    fun nitida(n: Int): Double {
        val p = d0.filterIndexed { i, _ -> inteiro(s0[i][1]) == n }
        if (p.size < 4) return 0.0
        val cantos = listOf(p[0], p[1], p[3], p[2])
        fun liso(x: Int, y: Int): Double {
            val c = max(0, x - 4)..min(w - 1, x + 4)
            return c.sumOf { v[y * w + it].toDouble() } / (c.last - c.first + 1)
        }
        fun menor(x: Int, de: Int, ate: Int) = (max(0, de) until min(h, ate)).minOfOrNull { liso(x, it) } ?: Double.POSITIVE_INFINITY
        val notas = ArrayList<Double>()
        for (x in max(0, ceil(cantos.minOf { it[0] }).toInt())..floor(min(w - 1.0, cantos.maxOf { it[0] })).toInt() step 4) {
            val ys = cantos.indices.mapNotNull { i ->
                val o = cantos[i]
                val f = cantos[(i + 1) % 4]
                if ((o[0] - x) * (f[0] - x) <= 0 && o[0] != f[0]) o[1] + (f[1] - o[1]) * (x - o[0]) / (f[0] - o[0]) else null
            }
            if (ys.size < 2) continue
            val de = max(0, inteiro(ys.min()))
            val ate = min(h - 1, inteiro(ys.max())) + 1
            val alt = ate - de
            if (alt < 3) continue
            val t = max(1, alt / 4)
            val fora = floor(0.9 * alt).toInt()
            val miolo = (de + t until ate - t).sumOf { liso(x, it) } / (ate - t - de - t)
            val chao = max(menor(x, de - fora, de + t), menor(x, ate - t, ate + fora))
            notas.add((miolo - chao) / (chao + 8))
        }
        return if (notas.size > 5) mediana(notas) else 0.0
    }

    /** Quanto o lugar da listra k, ou um pouco ao lado, é mais claro que os dois vãos vizinhos. */
    fun relevo(k: Int): Double {
        fun claroEm(t: Double): Double {
            val v = ArrayList<Double>()
            for (s in passos(0.05, 0.95, 40)) for (d in doubleArrayOf(-0.1, 0.0, 0.1)) {
                val (x, y) = foto(s, k + t + d)
                if (dentro(x, y, 1)) v.add(ler(x, y))
            }
            return if (v.size > 30) mediana(v) else Double.NaN
        }
        var melhor = -1.0
        for (m in doubleArrayOf(-0.3, -0.2, -0.1, 0.0, 0.1, 0.2, 0.3)) {
            val chao = max(claroEm(m - 0.5), claroEm(m + 0.5))
            val nota = (claroEm(m) - chao) / (chao + 8)
            if (nota > melhor) melhor = nota
        }
        return melhor
    }

    /** Em que t a listra n da medição do recorte ficou. */
    fun ondeEsta(n: Int): Double {
        val p = d0.filterIndexed { i, _ -> inteiro(s0[i][1]) == n }
        return chao(p.map { it[0] }.average(), p.map { it[1] }.average())[1]
    }

    fun cantos(k: Double) = listOf(0 to -1, 1 to -1, 1 to 1, 0 to 1).map { (s, l) -> foto(s.toDouble(), k + l * a / 2) }
}

/** Uma listra da faixa inteira. [i]: pontos dela (y * largura + x); [tem]: quais têm tinta, nulo na que sumiu; [cantos]: [x, y]. */
class ListraInteira(val n: Int, val tinta: Double, val sumiu: Boolean, val i: IntArray, val tem: BooleanArray?, val cantos: List<DoubleArray>)

private class Posta(val k: Int, val m: Double, val r: Miolo, var sumiu: Boolean, var tinta: Double)
private class Adiante(
    val k: Int, val m: Double, val r: Miolo, val px: Double, val v: Double, val coberta: Double, val minha: Boolean,
    var tipo: Char, val naRua: Double, var tinta: Double, val resto: Double, // tipo: v de vista, s de sumida, d de dúvida
)

/**
 * [claro]: menor canal (0 a 255) do quadrado de baixo da foto, [w] x [h]; [grade] e [recorte] (x1, y1, x2, y2 nesse
 * quadrado): da medição; [alto]: altura da foto inteira na mesma escala; [escala]: quanto a foto foi ampliada.
 * Nulo: vale a medição do recorte.
 */
fun completarFaixa(claro: ByteArray, w: Int, h: Int, grade: GradeFoto, recorte: DoubleArray, alto: Double, escala: Double, piso: Piso): List<ListraInteira>? {
    val faixa = Faixa(claro, w, h, grade, recorte, alto, piso)
    val med = grade.listras.associateBy { it.n }
    val vistas = grade.listras.filter { !it.sumiu && it.tinta != null }.map { it.n }
    val claras = vistas.filter { faixa.nitida(it) > NITIDA }
    faixa.ns = if (claras.size >= 2) claras else vistas // só começa pelas que são mesmo mais claras que o chão
    if (faixa.ns.size < 2 || !faixa.crescer()) return null
    fun nota(k: Int) = faixa.q[k] ?: -1.0
    val boas = faixa.ns.filter { it in med && nota(it) >= 0.35 }
    if (boas.size < 2) return null
    faixa.igualar()
    val firmes = faixa.ns.filter { nota(it) >= 0.7 }
    faixa.aparar(if (firmes.size >= 3) firmes else faixa.ns.filter { nota(it) >= 0.35 })
    val doRecorte = faixa.ns.filter { it in med && (it in claras || claras.size < 2) }
    if (doRecorte.isEmpty() || mediana(doRecorte.map { faixa.certas(it, 0.15).first }) < 0.5) return null // a perspectiva não assentou nas listras vistas
    val c0 = mediana(boas.map { k -> faixa.forca(k).let { if (it.isEmpty()) 0.0 else quantil(it, 0.75) } })

    val postas = ArrayList<Posta>()
    for (k in doRecorte.min()..doRecorte.max()) {
        val l = med[k]
        // a conta não assentou nesta: vale o lugar em que o recorte a viu
        val m = if (l != null && !l.sumiu && faixa.certas(k, 0.15).first < 0.35) (faixa.ondeEsta(k) - k).coerceIn(-0.45, 0.45) else 0.0
        val r = faixa.pontos(k + m) ?: continue
        val sumiu = l?.sumiu == true ||
            (k !in faixa.ns && faixa.certas(k, 0.3).first < 0.35 && faixa.coberta(k.toDouble(), c0) < 0.45 && faixa.relevo(k) <= NITIDA)
        postas.add(Posta(k, m, r, sumiu, if (sumiu) 0.0 else r.tinta))
    }
    if (!grade.vira) for (passo in intArrayOf(-1, 1)) {
        val l = ArrayList<Adiante>()
        var k = if (passo < 0) doRecorte.min() else doRecorte.max()
        while (l.size < 14) {
            k += passo
            if (!faixa.naFrente(k.toDouble())) break
            val px = faixa.tamanho(k)
            val (naRua, aparece) = faixa.naRua(k.toDouble())
            val minha = k in faixa.ns
            if (px < LONGE_VISTA || aparece < 0.25 || naRua < 0.6) break
            var (v, m) = faixa.certas(k, 0.3)
            val (v2, m2) = faixa.certas(k, 0.5)
            if (v < 0.45 && v2 >= 0.55) { // um pouco fora do lugar, mas com as duas beiradas bem marcadas
                v = v2
                m = m2
            }
            val viu = minha || v >= 0.5
            if (minha || !viu) m = 0.0
            val coberta = faixa.coberta(k + m, c0)
            val r = faixa.pontos(k + m)
            if (r == null || (px / escala < LONGE_SUMIDA && !viu)) break // longe demais para dizer que falta; a que aparece continua marcada
            val t = r.tinta
            val tipo = if (viu) (if (coberta - t < 0.35) 'v' else 'd') else if (coberta < 0.33) 's' else 'd'
            l.add(
                Adiante(
                    k, m, r, px / escala, v, coberta, minha, tipo, min(naRua, faixa.naRua(k + 0.55 * passo).first),
                    if (tipo == 'v') t else 0.0, r.z.count { it > PARTE_BOA * c0 }.toDouble() / r.z.size,
                ),
            )
        }
        var fim = -1 // só vai até a última listra confirmada
        l.forEachIndexed { n, o ->
            if (o.tipo == 'v' && n - fim <= 4 && ((o.coberta >= 0.45 && o.v >= (if (o.minha) 0.3 else 0.45)) || (o.coberta >= (if (o.minha) 0.1 else 0.25) && o.v >= (if (o.minha) 0.45 else 0.6))) && (n - fim == 1 || o.px >= 18)) fim = n
        }
        for (o in l.take(fim + 1)) if (o.tipo != 'v') { // no meio, sem beiradas claras mas com algum resto: mede contra a tinta boa das outras
            val existe = (o.tipo == 'd' && o.resto >= 0.1) || faixa.relevo(o.k) > NITIDA
            o.tipo = if (existe) 'v' else 's'
            o.tinta = if (existe) o.resto else 0.0
            o.r.tem = BooleanArray(o.r.z.size) { o.r.z[it] > PARTE_BOA * c0 }
        }
        while (fim >= 0 && l[fim].px < LONGE && l[fim].tinta < 0.4) fim-- // longe e borrada: não dá para medir
        val novas = l.take(fim + 1).map { Posta(it.k, it.m, it.r, it.tipo == 's', it.tinta) }
        val extra = ArrayList<Posta>()
        if (passo < 0) for (o in l.drop(fim + 1)) { // do outro lado, segue até o meio-fio
            if (o.naRua < RUA || o.px < LONGE_SUMIDA || o.coberta >= (if (extra.size < 2) 0.4 else 0.6) || o.resto > 0.3 || o.v >= 0.45 || faixa.relevo(o.k) > NITIDA) break
            extra.add(Posta(o.k, o.m, o.r, true, 0.0))
        }
        postas.addAll(novas)
        if (postas.any { it.sumiu }) postas.addAll(extra) // só se a faixa já mostra que perdeu listra
    }
    // não pode dizer que sumiu uma listra que a medição do recorte está vendo: aí a perspectiva está errada
    for (r in postas) if (r.sumiu) for (l in med.values) {
        if (!l.sumiu && (l.tinta ?: -1.0) >= 0.3 && abs(faixa.ondeEsta(l.n) - r.k) < 0.3 && faixa.nitida(l.n) > NITIDA) return null
    }
    postas.sortBy { it.k }
    fun vazia(r: Posta) = !r.sumiu && r.tinta < VAZIA // na ponta, quase sem tinta: não se distingue de rua sem listra
    while (postas.isNotEmpty() && vazia(postas.first())) postas.removeAt(0)
    while (postas.isNotEmpty() && vazia(postas.last())) postas.removeAt(postas.size - 1)
    // as listras vistas saíram bem mais vazias que no recorte: o tamanho tirado da maior está errado
    val diferencas = postas.filter { !it.sumiu }.mapNotNull { r -> med[r.k]?.tinta?.let { it - r.tinta } }
    if (diferencas.isNotEmpty() && diferencas.average() > DIFERENCA) return null
    if (postas.isEmpty() || postas.size < claras.size) return null // nunca marca menos listras que a medição do recorte
    return postas.map { ListraInteira(it.k, it.tinta, it.sumiu, it.r.i, if (it.sumiu) null else it.r.tem, faixa.cantos(it.k + it.m)) }
}
