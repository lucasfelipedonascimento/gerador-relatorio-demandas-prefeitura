package br.ruaemdia.mapeamento

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import org.json.JSONArray
import org.json.JSONObject
import java.nio.FloatBuffer
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** caixa em fração da imagem; nula quando o modelo só classifica a cena. */
data class Achado(val tipo: String, val conf: Float, val caixa: RectF?)

private const val LADO = 640
private const val LADO_CENA = 224
private const val LIMIAR_CENA = 0.6
private const val LIMIAR_FAIXA = 0.8f // experimental: corte escolhido nas fotos de validação do treino
// detectores de várias classes: cortes escolhidos na validação do treino, na ordem das classes do modelo
private class Deteccao(val tipos: List<String>, val cortes: FloatArray, val soRua: Boolean)
private val VIAS = Deteccao(listOf("buraco", "rachadura"), floatArrayOf(0.53f, 0.5f), soRua = true)
// lombada amarela e preta (experimental): acha a lombada, mas não diz se a pintura está apagada
private val LOMBADA = Deteccao(listOf("lombada"), floatArrayOf(0.6f), soRua = true)
// a classe de placa do cidade.onnx não é mais usada: o corte 2 nunca é alcançado
private val CIDADE = Deteccao(listOf("pichacao", "placa"), floatArrayOf(0.7f, 2f), soRua = false)
// entulho pequeno e distante, visto de carro ou moto (experimental): só a classe de entulho é usada
private val ENTULHO = Deteccao(listOf("lixo", "entulho", "poda"), floatArrayOf(2f, 0.8f, 2f), soRua = false)
// placa em duas etapas (experimental): um modelo acha a placa, outro diz se o recorte está danificado
private const val LIMIAR_PLACA = 0.5f
private const val LIMIAR_DANO = 0.8f
private const val LADO_RECORTE = 224
private const val MARGEM_PLACA = 0.15f
private val ZERO = floatArrayOf(0f, 0f, 0f)
private val UM = floatArrayOf(1f, 1f, 1f)
private val MEDIA = floatArrayOf(0.48145466f, 0.4578275f, 0.40821073f)
private val DESVIO = floatArrayOf(0.26862954f, 0.26130258f, 0.27577711f)

/** Mesmos modelos e mesmas regras do PWA (public/js/ia-worker.js). Usar sempre da mesma thread. */
class Ia(context: Context) : AutoCloseable {
    private val ambiente = OrtEnvironment.getEnvironment()
    private val opcoes = OrtSession.SessionOptions().apply {
        // metade dos núcleos: o outro app (navegação) também precisa do processador
        setIntraOpNumThreads(min(4, max(1, Runtime.getRuntime().availableProcessors() / 2)))
    }
    private val vias = abrir(context, "vias.onnx")
    private val cidade = abrir(context, "cidade.onnx")
    private val cena = abrir(context, "cena.onnx")
    private val faixa = abrir(context, "faixa.onnx")
    private val placa = abrir(context, "placa.onnx")
    private val estadoPlaca = abrir(context, "placa-estado.onnx")
    private val entulho = abrir(context, "entulho.onnx")
    private val lombada = abrir(context, "lombada.onnx")
    private val classes: List<String>
    private val frases: List<FloatArray>
    private val suave = Paint(Paint.FILTER_BITMAP_FLAG)

    private class TipoNovo(val tipo: String, val corte: Double, val frases: List<FloatArray>)
    private val normais: List<FloatArray>
    private val novos: List<TipoNovo>
    private val pedra: TipoNovo
    private val naoPedra: List<FloatArray>
    private val fracaoPedra: Double
    // cabeça treinada sobre o vetor do cena.onnx, para separar entulho de lixo (cena-entulho.json)
    private val pesosEntulho: List<FloatArray>
    private val viesEntulho: FloatArray
    private val escalaEntulho: Double
    private val corteEntulho: Double
    private val classeEntulho: Int

    init {
        val json = JSONObject(context.assets.open("cena.json").bufferedReader().use { it.readText() })
        val c = json.getJSONArray("classes")
        val e = json.getJSONArray("emb")
        classes = List(c.length()) { c.getString(it) }
        frases = vetores(e)
        val mais = JSONObject(context.assets.open("cena-novos.json").bufferedReader().use { it.readText() })
        normais = vetores(mais.getJSONArray("normais"))
        val p = mais.getJSONObject("pedra")
        pedra = TipoNovo("pedra", p.getDouble("corte"), vetores(p.getJSONArray("emb")))
        naoPedra = vetores(p.getJSONArray("contra"))
        fracaoPedra = p.getDouble("fracao")
        val cabeca = JSONObject(context.assets.open("cena-entulho.json").bufferedReader().use { it.readText() })
        pesosEntulho = vetores(cabeca.getJSONArray("pesos"))
        val vies = cabeca.getJSONArray("vies")
        viesEntulho = FloatArray(vies.length()) { vies.getDouble(it).toFloat() }
        escalaEntulho = cabeca.getDouble("escala")
        corteEntulho = cabeca.getDouble("corte")
        val nomes = cabeca.getJSONArray("classes")
        classeEntulho = (0 until nomes.length()).first { nomes.getString(it) == "entulho" }
        val t = mais.getJSONArray("tipos")
        novos = List(t.length()) { i ->
            val o = t.getJSONObject(i)
            TipoNovo(o.getString("tipo"), o.getDouble("corte"), vetores(o.getJSONArray("emb")))
        }
    }

    private fun vetores(lista: JSONArray) = List(lista.length()) { i ->
        val linha = lista.getJSONArray(i)
        FloatArray(linha.length()) { linha.getDouble(it).toFloat() }
    }

    /** Semelhança da imagem com cada frase, virada em probabilidades. */
    private fun probabilidades(e: FloatArray, norma: Double, lista: List<FloatArray>): DoubleArray {
        val s = DoubleArray(lista.size) { f ->
            var soma = 0.0
            for (i in e.indices) soma += lista[f][i] * e[i]
            100 * soma / norma
        }
        val topo = s.max()
        val p = DoubleArray(s.size) { exp(s[it] - topo) }
        val total = p.sum()
        return DoubleArray(p.size) { p[it] / total }
    }

    /** Chance de ser entulho, pela cabeça treinada. */
    private fun chanceDeEntulho(e: FloatArray, norma: Double): Double {
        val s = DoubleArray(pesosEntulho.size) { c ->
            var soma = 0.0
            for (i in e.indices) soma += pesosEntulho[c][i] * e[i]
            viesEntulho[c] + escalaEntulho * soma / norma
        }
        val topo = s.max()
        val p = DoubleArray(s.size) { exp(s[it] - topo) }
        return p[classeEntulho] / p.sum()
    }

    private fun abrir(context: Context, nome: String) =
        ambiente.createSession(context.assets.open(nome).use { it.readBytes() }, opcoes)

    /**
     * Roda os modelos um a um e entrega o que cada um achou assim que ele responde, sem esperar os demais.
     * A ordem importa: a tela da câmera destaca o primeiro achado.
     */
    fun analisar(imagem: Bitmap, achou: (List<Achado>) -> Unit) {
        fun entregar(achados: List<Achado>) {
            if (achados.isNotEmpty()) achou(achados)
        }
        val doAsfalto = detectar(vias, imagem, VIAS)
        entregar(listOfNotNull(doAsfalto.find { it.tipo == "buraco" }))
        val daCena = classificarCena(imagem)
        entregar(daCena)
        // o detector de entulho só entra quando a cena não mostrou lixo nem entulho
        if (daCena.none { it.tipo == "lixo" || it.tipo == "entulho" }) entregar(detectar(entulho, imagem, ENTULHO))
        entregar(listOfNotNull(acharFaixa(imagem)))
        entregar(detectar(lombada, imagem, LOMBADA))
        entregar(listOfNotNull(doAsfalto.find { it.tipo == "rachadura" }?.takeUnless { ehParalelepipedo(imagem) }))
        entregar(detectar(cidade, imagem, CIDADE))
        entregar(listOfNotNull(acharPlacaDanificada(imagem)))
    }

    /** Olha de perto o chão (três quadrados pequenos na base). No paralelepípedo, a junta parece rachadura. */
    private fun ehParalelepipedo(img: Bitmap): Boolean {
        val m = (min(img.width, img.height) * fracaoPedra).toInt()
        var soma = 0.0
        for (x in listOf(0, (img.width - m) / 2, img.width - m)) {
            val recorte = Bitmap.createScaledBitmap(Bitmap.createBitmap(img, x, img.height - m, m, m), LADO_CENA, LADO_CENA, true)
            tensor(recorte, MEDIA, DESVIO).use { entrada ->
                cena.run(mapOf("pixel_values" to entrada)).use { r ->
                    val buffer = (r.get("image_embeds").get() as OnnxTensor).floatBuffer
                    val e = FloatArray(buffer.remaining()).also { buffer.get(it) }
                    val norma = sqrt(e.sumOf { (it * it).toDouble() })
                    soma += probabilidades(e, norma, pedra.frases + naoPedra).take(pedra.frases.size).sum()
                }
            }
        }
        return soma / 3 >= pedra.corte
    }

    private fun tensor(quadrado: Bitmap, media: FloatArray, desvio: FloatArray): OnnxTensor {
        val lado = quadrado.width
        val n = lado * lado
        val px = IntArray(n)
        quadrado.getPixels(px, 0, lado, 0, 0, lado, lado)
        val v = FloatArray(3 * n)
        for (i in 0 until n) {
            val c = px[i]
            v[i] = ((c shr 16 and 255) / 255f - media[0]) / desvio[0]
            v[n + i] = ((c shr 8 and 255) / 255f - media[1]) / desvio[1]
            v[2 * n + i] = ((c and 255) / 255f - media[2]) / desvio[2]
        }
        return OnnxTensor.createTensor(ambiente, FloatBuffer.wrap(v), longArrayOf(1, 3, lado.toLong(), lado.toLong()))
    }

    /**
     * A candidata mais forte de cada classe, acima do corte. A imagem é esticada para 640 px, como no treino.
     * Com `soRua`, em foto em pé olha só o quadrado de baixo.
     */
    private fun detectar(sessao: OrtSession, img: Bitmap, d: Deteccao): List<Achado> {
        val alto = if (d.soRua) min(img.height, img.width) else img.height
        val topo = img.height - alto
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, Rect(0, topo, img.width, img.height), Rect(0, 0, LADO, LADO), suave)
        tensor(tela, ZERO, UM).use { entrada ->
            sessao.run(mapOf("images" to entrada)).use { r ->
                val notas = (r.get("notas").get() as OnnxTensor).floatBuffer // [1, n, classes]
                val caixas = (r.get("caixas").get() as OnnxTensor).floatBuffer
                val classes = d.tipos.size
                return d.tipos.indices.mapNotNull { c ->
                    var m = -1
                    var conf = d.cortes[c]
                    for (i in 0 until notas.remaining() / classes) if (notas.get(i * classes + c) >= conf) {
                        conf = notas.get(i * classes + c)
                        m = i
                    }
                    if (m < 0) return@mapNotNull null
                    val cw = caixas.get(m * 4 + 2)
                    val ch = caixas.get(m * 4 + 3)
                    val x = max(0f, caixas.get(m * 4) - cw / 2)
                    val y = max(0f, caixas.get(m * 4 + 1) - ch / 2)
                    val acima = (topo + y * alto) / img.height
                    Achado(d.tipos[c], conf, RectF(x, acima, x + min(1 - x, cw), acima + min(1 - y, ch) * alto / img.height))
                }
            }
        }
    }

    /** Faixa de pedestre apagada (experimental). Devolve a candidata mais forte acima do corte. */
    private fun acharFaixa(img: Bitmap): Achado? {
        // em pé, olha só o quadrado de baixo, onde está a rua; deitado, a foto inteira
        val alto = min(img.height, img.width)
        val topo = img.height - alto
        val esc = LADO.toFloat() / max(img.width, alto)
        val w = img.width * esc
        val h = alto * esc
        val dx = (LADO - w) / 2
        val dy = (LADO - h) / 2
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).apply {
            drawColor(Color.rgb(114, 114, 114))
            drawBitmap(img, Rect(0, topo, img.width, img.height), RectF(dx, dy, dx + w, dy + h), suave)
        }
        tensor(tela, ZERO, UM).use { entrada ->
            faixa.run(mapOf("images" to entrada)).use { r ->
                val notas = (r.get("notas").get() as OnnxTensor).floatBuffer
                var m = -1
                var conf = LIMIAR_FAIXA
                for (i in 0 until notas.remaining()) if (notas.get(i) >= conf) {
                    conf = notas.get(i)
                    m = i
                }
                if (m < 0) return null
                val c = (r.get("caixas").get() as OnnxTensor).floatBuffer
                val cw = c.get(m * 4 + 2)
                val ch = c.get(m * 4 + 3)
                val x = max(0f, ((c.get(m * 4) - cw / 2) * LADO - dx) / w)
                val y = max(0f, ((c.get(m * 4 + 1) - ch / 2) * LADO - dy) / h)
                val larg = min(1 - x, cw * LADO / w)
                val alt = min(1 - y, ch * LADO / h)
                val acima = (topo + y * alto) / img.height
                return Achado("faixa", conf, RectF(x, acima, x + larg, acima + alt * alto / img.height))
            }
        }
    }

    /** Sobreposição de duas caixas: área comum dividida pela área total. */
    private fun sobreposicao(a: RectF, b: RectF): Float {
        val i = max(0f, min(a.right, b.right) - max(a.left, b.left)) * max(0f, min(a.bottom, b.bottom) - max(a.top, b.top))
        val u = a.width() * a.height() + b.width() * b.height() - i
        return if (u > 0) i / u else 0f
    }

    /** Placa de trânsito danificada (experimental). Olha cada placa achada e devolve a de maior chance de dano. */
    private fun acharPlacaDanificada(img: Bitmap): Achado? {
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, null, Rect(0, 0, LADO, LADO), suave)
        val candidatas = tensor(tela, ZERO, UM).use { entrada ->
            placa.run(mapOf("images" to entrada)).use { r ->
                val notas = (r.get("notas").get() as OnnxTensor).floatBuffer
                val caixas = (r.get("caixas").get() as OnnxTensor).floatBuffer
                (0 until notas.remaining()).filter { notas.get(it) >= LIMIAR_PLACA }
                    .sortedByDescending { notas.get(it) }
                    .map { i ->
                        val cx = caixas.get(i * 4)
                        val cy = caixas.get(i * 4 + 1)
                        val cw = caixas.get(i * 4 + 2)
                        val ch = caixas.get(i * 4 + 3)
                        RectF(max(cx - cw / 2, 0f), max(cy - ch / 2, 0f), min(cx + cw / 2, 1f), min(cy + ch / 2, 1f))
                    }
            }
        }
        val vistas = ArrayList<RectF>()
        var melhor: Achado? = null
        for (q in candidatas) {
            if (vistas.any { sobreposicao(q, it) >= 0.5f }) continue // a mesma placa de novo
            vistas.add(q)
            // recorte com 15% de folga, como no treino
            val mx = q.width() * MARGEM_PLACA
            val my = q.height() * MARGEM_PLACA
            val x1 = (max(q.left - mx, 0f) * img.width).toInt()
            val y1 = (max(q.top - my, 0f) * img.height).toInt()
            val x2 = min((min(q.right + mx, 1f) * img.width).toInt() + 1, img.width)
            val y2 = min((min(q.bottom + my, 1f) * img.height).toInt() + 1, img.height)
            if (x2 <= x1 || y2 <= y1) continue
            val recorte = Bitmap.createBitmap(LADO_RECORTE, LADO_RECORTE, Bitmap.Config.ARGB_8888)
            Canvas(recorte).drawBitmap(img, Rect(x1, y1, x2, y2), Rect(0, 0, LADO_RECORTE, LADO_RECORTE), suave)
            val conf = tensor(recorte, ZERO, UM).use { entrada ->
                estadoPlaca.run(mapOf("images" to entrada)).use { r -> (r.get("dano").get() as OnnxTensor).floatBuffer.get(0) }
            }
            if (conf >= LIMIAR_DANO && conf > (melhor?.conf ?: 0f)) melhor = Achado("placa", conf, q)
        }
        return melhor
    }

    /** Recortes quadrados encostados na base da imagem, onde ficam a rua e a calçada. */
    private fun recortes(img: Bitmap): List<Bitmap> {
        val w = img.width
        val h = img.height
        val m = min(w, h)
        val xs = if (w > 1.15 * h) listOf(0, (w - m) / 2, w - m) else listOf(0)
        return xs.map { x -> Bitmap.createScaledBitmap(Bitmap.createBitmap(img, x, h - m, m, m), LADO_CENA, LADO_CENA, true) }
    }

    /** Lixo, entulho ou mato (só o mais provável) e os tipos novos, que são julgados um a um. */
    private fun classificarCena(img: Bitmap): List<Achado> {
        val melhor = HashMap<String, Double>()
        val dosNovos = HashMap<String, Double>()
        var entulhado = 0.0
        for (recorte in recortes(img)) {
            tensor(recorte, MEDIA, DESVIO).use { entrada ->
                cena.run(mapOf("pixel_values" to entrada)).use { r ->
                    val buffer = (r.get("image_embeds").get() as OnnxTensor).floatBuffer
                    val e = FloatArray(buffer.remaining()).also { buffer.get(it) }
                    val norma = sqrt(e.sumOf { (it * it).toDouble() })
                    entulhado = max(entulhado, chanceDeEntulho(e, norma))
                    val p = probabilidades(e, norma, frases)
                    val soma = HashMap<String, Double>()
                    p.forEachIndexed { i, v -> soma.merge(classes[i], v, Double::plus) }
                    soma.forEach { (k, v) -> melhor.merge(k, v) { a, b -> max(a, b) } }
                    // cada tipo novo disputa sozinho com as frases de sempre, sem mudar o resultado acima
                    for (t in novos) {
                        val v = probabilidades(e, norma, t.frases + frases + normais).take(t.frases.size).sum()
                        dosNovos.merge(t.tipo, v) { a, b -> max(a, b) }
                    }
                }
            }
        }
        melhor.remove("nada")
        // lixo e entulho se confundem: fica só o mais provável
        var principal = melhor.maxByOrNull { it.value }?.takeIf { it.value >= LIMIAR_CENA }?.toPair()
        // as frases chamam pilha de entulho de lixo: aí quem decide é a cabeça treinada
        if (principal?.first == "lixo" && entulhado >= corteEntulho) principal = "entulho" to entulhado
        return listOfNotNull(principal?.let { Achado(it.first, it.second.toFloat(), null) }) +
            novos.mapNotNull { t -> dosNovos[t.tipo]?.takeIf { it >= t.corte }?.let { Achado(t.tipo, it.toFloat(), null) } }
    }

    override fun close() {
        vias.close()
        cidade.close()
        cena.close()
        faixa.close()
        placa.close()
        estadoPlaca.close()
        entulho.close()
        lombada.close()
        opcoes.close()
    }
}
