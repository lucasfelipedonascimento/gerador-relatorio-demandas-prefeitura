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
private const val LIMIAR_BURACO = 0.4f
private const val LIMIAR_CENA = 0.6
private const val LIMIAR_FAIXA = 0.8f // experimental: corte escolhido nas fotos de validação do treino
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
    private val detector = abrir(context, "buraco.onnx")
    private val cena = abrir(context, "cena.onnx")
    private val faixa = abrir(context, "faixa.onnx")
    private val classes: List<String>
    private val frases: List<FloatArray>
    private val suave = Paint(Paint.FILTER_BITMAP_FLAG)

    init {
        val json = JSONObject(context.assets.open("cena.json").bufferedReader().use { it.readText() })
        val c = json.getJSONArray("classes")
        val e = json.getJSONArray("emb")
        classes = List(c.length()) { c.getString(it) }
        frases = List(e.length()) { i ->
            val linha = e.getJSONArray(i)
            FloatArray(linha.length()) { linha.getDouble(it).toFloat() }
        }
    }

    private fun abrir(context: Context, nome: String) =
        ambiente.createSession(context.assets.open(nome).use { it.readBytes() }, opcoes)

    fun analisar(imagem: Bitmap): List<Achado> = listOfNotNull(acharBuraco(imagem), classificarCena(imagem), acharFaixa(imagem))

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

    private fun acharBuraco(img: Bitmap): Achado? {
        val esc = LADO.toFloat() / max(img.width, img.height)
        val w = img.width * esc
        val h = img.height * esc
        val dx = (LADO - w) / 2
        val dy = (LADO - h) / 2
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).apply {
            drawColor(Color.rgb(114, 114, 114))
            drawBitmap(img, null, RectF(dx, dy, dx + w, dy + h), suave)
        }
        tensor(tela, ZERO, UM).use { entrada ->
            detector.run(mapOf("images" to entrada)).use { r ->
                val saida = r.get(0) as OnnxTensor // [1, 4 + classes, n]; classe 0 = buraco
                val n = saida.info.shape[2].toInt()
                val v = saida.floatBuffer
                var m = -1
                var conf = LIMIAR_BURACO
                for (i in 0 until n) if (v.get(4 * n + i) > conf) {
                    conf = v.get(4 * n + i)
                    m = i
                }
                if (m < 0) return null
                val bw = v.get(2 * n + m)
                val bh = v.get(3 * n + m)
                val x = max(0f, (v.get(m) - bw / 2 - dx) / w)
                val y = max(0f, (v.get(n + m) - bh / 2 - dy) / h)
                return Achado("buraco", conf, RectF(x, y, x + min(1 - x, bw / w), y + min(1 - y, bh / h)))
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

    /** Recortes quadrados encostados na base da imagem, onde ficam a rua e a calçada. */
    private fun recortes(img: Bitmap): List<Bitmap> {
        val w = img.width
        val h = img.height
        val m = min(w, h)
        val xs = if (w > 1.15 * h) listOf(0, (w - m) / 2, w - m) else listOf(0)
        return xs.map { x -> Bitmap.createScaledBitmap(Bitmap.createBitmap(img, x, h - m, m, m), LADO_CENA, LADO_CENA, true) }
    }

    private fun classificarCena(img: Bitmap): Achado? {
        val melhor = HashMap<String, Double>()
        for (recorte in recortes(img)) {
            tensor(recorte, MEDIA, DESVIO).use { entrada ->
                cena.run(mapOf("pixel_values" to entrada)).use { r ->
                    val buffer = (r.get("image_embeds").get() as OnnxTensor).floatBuffer
                    val e = FloatArray(buffer.remaining()).also { buffer.get(it) }
                    val norma = sqrt(e.sumOf { (it * it).toDouble() })
                    val s = DoubleArray(frases.size) { f ->
                        var soma = 0.0
                        for (i in e.indices) soma += frases[f][i] * e[i]
                        100 * soma / norma
                    }
                    val topo = s.max()
                    val p = DoubleArray(s.size) { exp(s[it] - topo) }
                    val total = p.sum()
                    val soma = HashMap<String, Double>()
                    p.forEachIndexed { i, v -> soma.merge(classes[i], v / total, Double::plus) }
                    soma.forEach { (k, v) -> melhor.merge(k, v) { a, b -> max(a, b) } }
                }
            }
        }
        melhor.remove("nada")
        // lixo e entulho se confundem: fica só o mais provável
        val (tipo, conf) = melhor.maxByOrNull { it.value } ?: return null
        return if (conf >= LIMIAR_CENA) Achado(tipo, conf.toFloat(), null) else null
    }

    override fun close() {
        detector.close()
        cena.close()
        faixa.close()
        opcoes.close()
    }
}
