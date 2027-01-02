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
import java.nio.FloatBuffer
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

private const val LADO = 640
private const val LIMIAR = 0.5f // baixo de propósito: borrar um pouco a mais custa menos que mostrar um rosto
private const val FOLGA = 0.15f
private const val LADO_PLACA = 384
private const val LIMIAR_PLACA = 0.3f
private const val LADO_DETECTOR = 640
private const val LIMIAR_VEICULO = 0.15f // baixo de propósito: carro borrado ou cortado ainda conta
private const val LIMIAR_SINAL = 0.5f

/**
 * Acha rostos (YuNet) e placas de veículos e os transforma em mosaico antes de a foto ser gravada.
 * Mesmas regras do PWA (public/js/ia-worker.js). Se falhar, lança: foto sem passar por aqui não é salva.
 */
object Rostos {
    /** Borrar pode esperar; a IA que olha a rua, não: um núcleo só, sem girar à toa entre uma conta e outra. */
    private val opcoes by lazy {
        OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(1)
            addConfigEntry("session.intra_op.allow_spinning", "0")
        }
    }
    private var sessao: OrtSession? = null
    private var sessaoPlaca: OrtSession? = null
    private var sessaoVeiculo: OrtSession? = null
    private var sessaoSinal: OrtSession? = null

    /** Cópia da foto com os rostos e as placas de veículos borrados. */
    @Synchronized
    fun borrar(context: Context, foto: Bitmap): Bitmap {
        val caixas = achar(context, foto) + acharPlacas(context, foto)
        return pixelar(foto, caixas, FOLGA)
    }

    /** Cópia da foto com as áreas (em fração da imagem) transformadas num mosaico que não se desfaz. */
    fun pixelar(foto: Bitmap, caixas: List<RectF>, folga: Float = 0f): Bitmap {
        val copia = foto.copy(Bitmap.Config.ARGB_8888, true)
        val tela = Canvas(copia)
        val semFiltro = Paint()
        for (c in caixas) {
            val x = max(0, floor((c.left - c.width() * folga) * copia.width).toInt())
            val y = max(0, floor((c.top - c.height() * folga) * copia.height).toInt())
            val w = min(copia.width, ceil((c.right + c.width() * folga) * copia.width).toInt()) - x
            val h = min(copia.height, ceil((c.bottom + c.height() * folga) * copia.height).toInt()) - y
            if (w < 1 || h < 1) continue
            val bloco = max(6f, max(w, h) / 8f)
            val pouco = Bitmap.createScaledBitmap(
                Bitmap.createBitmap(copia, x, y, w, h),
                max(1, (w / bloco).roundToInt()), max(1, (h / bloco).roundToInt()), true,
            )
            tela.drawBitmap(pouco, null, Rect(x, y, x + w, y + h), semFiltro)
        }
        return copia
    }

    /** Pedaços de 640 px que cobrem um lado, com sobra entre eles. */
    private fun posicoes(n: Int): List<Int> {
        if (n <= LADO) return listOf(0)
        val k = ceil((n - LADO) / 480.0).toInt() + 1
        return List(k) { (it * (n - LADO).toDouble() / (k - 1)).roundToInt() }
    }

    /** Olha a foto inteira e em pedaços, para achar rostos pequenos. */
    private fun achar(context: Context, img: Bitmap): List<RectF> {
        val ambiente = OrtEnvironment.getEnvironment()
        val modelo = sessao ?: ambiente.createSession(context.assets.open("rosto.onnx").use { it.readBytes() }, opcoes)
            .also { sessao = it }
        val janelas = mutableListOf(Rect(0, 0, img.width, img.height))
        if (max(img.width, img.height) > LADO) {
            for (y in posicoes(img.height)) for (x in posicoes(img.width)) {
                janelas.add(Rect(x, y, x + min(LADO, img.width), y + min(LADO, img.height)))
            }
        }

        val caixas = mutableListOf<RectF>()
        val quadrado = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        val tela = Canvas(quadrado)
        val suave = Paint(Paint.FILTER_BITMAP_FLAG)
        val px = IntArray(LADO * LADO)
        val n = px.size
        val v = FloatArray(3 * n)
        for (janela in janelas) {
            val esc = min(1f, LADO.toFloat() / max(janela.width(), janela.height()))
            tela.drawColor(Color.BLACK)
            tela.drawBitmap(img, janela, RectF(0f, 0f, janela.width() * esc, janela.height() * esc), suave)
            quadrado.getPixels(px, 0, LADO, 0, 0, LADO, LADO)
            // o YuNet espera azul, verde, vermelho, de 0 a 255
            for (i in 0 until n) {
                val c = px[i]
                v[i] = (c and 255).toFloat()
                v[n + i] = (c shr 8 and 255).toFloat()
                v[2 * n + i] = (c shr 16 and 255).toFloat()
            }
            OnnxTensor.createTensor(ambiente, FloatBuffer.wrap(v), longArrayOf(1, 3, LADO.toLong(), LADO.toLong())).use { entrada ->
                modelo.run(mapOf("input" to entrada)).use { r ->
                    fun saida(nome: String) = (r.get(nome).get() as OnnxTensor).floatBuffer
                    for (passo in intArrayOf(8, 16, 32)) {
                        val cls = saida("cls_$passo")
                        val obj = saida("obj_$passo")
                        val bbox = saida("bbox_$passo")
                        val colunas = LADO / passo
                        for (i in 0 until cls.limit()) {
                            if (sqrt(cls.get(i).coerceIn(0f, 1f) * obj.get(i).coerceIn(0f, 1f)) < LIMIAR) continue
                            val w = exp(bbox.get(i * 4 + 2)) * passo
                            val h = exp(bbox.get(i * 4 + 3)) * passo
                            val x = (i % colunas + bbox.get(i * 4)) * passo - w / 2
                            val y = (i / colunas + bbox.get(i * 4 + 1)) * passo - h / 2
                            val esquerda = (janela.left + x / esc) / img.width
                            val alto = (janela.top + y / esc) / img.height
                            caixas.add(RectF(esquerda, alto, esquerda + w / esc / img.width, alto + h / esc / img.height))
                        }
                    }
                }
            }
        }
        return caixas
    }

    /**
     * Placas de veículos, olhando a foto inteira e em nove pedaços.
     * A moldura cinza em volta de cada pedaço parece uma placa para o modelo: daí o filtro de tamanho e formato.
     */
    private fun acharPlacas(context: Context, img: Bitmap): List<RectF> {
        val ambiente = OrtEnvironment.getEnvironment()
        val modelo = sessaoPlaca
            ?: ambiente.createSession(context.assets.open("placa-carro.onnx").use { it.readBytes() }, opcoes)
                .also { sessaoPlaca = it }
        val t = (max(img.width, img.height) * 0.55).toInt()
        fun inicios(n: Int) = listOf(0, max(0, (n - t) / 2), max(0, n - t)).distinct()
        val janelas = mutableListOf(Rect(0, 0, img.width, img.height))
        for (x in inicios(img.width)) for (y in inicios(img.height)) {
            janelas.add(Rect(x, y, min(x + t, img.width), min(y + t, img.height)))
        }

        val caixas = mutableListOf<RectF>()
        val quadrado = Bitmap.createBitmap(LADO_PLACA, LADO_PLACA, Bitmap.Config.ARGB_8888)
        val tela = Canvas(quadrado)
        val suave = Paint(Paint.FILTER_BITMAP_FLAG)
        val px = IntArray(LADO_PLACA * LADO_PLACA)
        val n = px.size
        val v = FloatArray(3 * n)
        val forma = longArrayOf(1, 3, LADO_PLACA.toLong(), LADO_PLACA.toLong())
        for (janela in janelas) {
            val esc = LADO_PLACA.toFloat() / max(janela.width(), janela.height())
            val w = (janela.width() * esc).roundToInt()
            val h = (janela.height() * esc).roundToInt()
            val dx = (LADO_PLACA - w) / 2
            val dy = (LADO_PLACA - h) / 2
            tela.drawColor(Color.rgb(114, 114, 114))
            tela.drawBitmap(img, janela, Rect(dx, dy, dx + w, dy + h), suave)
            quadrado.getPixels(px, 0, LADO_PLACA, 0, 0, LADO_PLACA, LADO_PLACA)
            for (i in 0 until n) {
                val c = px[i]
                v[i] = (c shr 16 and 255) / 255f
                v[n + i] = (c shr 8 and 255) / 255f
                v[2 * n + i] = (c and 255) / 255f
            }
            OnnxTensor.createTensor(ambiente, FloatBuffer.wrap(v), forma).use { entrada ->
                modelo.run(mapOf(modelo.inputNames.first() to entrada)).use { r ->
                    val d = (r.get(0) as OnnxTensor).floatBuffer // linhas de [lote, x0, y0, x1, y1, classe, nota]
                    for (i in 0 until d.limit() step 7) {
                        val largura = d.get(i + 3) - d.get(i + 1)
                        val altura = d.get(i + 4) - d.get(i + 2)
                        val proporcao = largura / max(altura, 1f)
                        if (d.get(i + 6) < LIMIAR_PLACA || largura >= 0.35f * w || altura >= 0.2f * h ||
                            proporcao <= 0.8f || proporcao >= 6f
                        ) continue
                        val esquerda = (janela.left + (d.get(i + 1) - dx) / esc) / img.width
                        val alto = (janela.top + (d.get(i + 2) - dy) / esc) / img.height
                        caixas.add(RectF(esquerda, alto, esquerda + largura / esc / img.width, alto + altura / esc / img.height))
                    }
                }
            }
        }
        return soEmVeiculos(context, img, caixas)
    }

    /**
     * O detector de placas de carro também dispara em bueiro, areia, lixo e placa de trânsito. Só se borra o que
     * está dentro de um veículo e fora de uma placa de trânsito.
     */
    private fun soEmVeiculos(context: Context, img: Bitmap, candidatas: List<RectF>): List<RectF> {
        if (candidatas.isEmpty()) return candidatas
        val veiculo = sessaoVeiculo ?: abrir(context, "veiculo.onnx").also { sessaoVeiculo = it }
        val sinal = sessaoSinal ?: abrir(context, "placa.onnx").also { sessaoSinal = it }
        val veiculos = achadasEm(veiculo, img, LIMIAR_VEICULO)
        val sinais = achadasEm(sinal, img, LIMIAR_SINAL)
        return candidatas.filter { c ->
            veiculos.any { it.contains(c.centerX(), c.centerY()) } && sinais.none { it.contains(c.centerX(), c.centerY()) }
        }
    }

    private fun abrir(context: Context, nome: String) =
        OrtEnvironment.getEnvironment().createSession(context.assets.open(nome).use { it.readBytes() }, opcoes)

    /** Caixas de um detector de uma classe, a partir da nota mínima. A foto inteira é esticada para 640 px. */
    private fun achadasEm(modelo: OrtSession, img: Bitmap, minima: Float): List<RectF> {
        val tela = Bitmap.createBitmap(LADO_DETECTOR, LADO_DETECTOR, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, null, Rect(0, 0, LADO_DETECTOR, LADO_DETECTOR), Paint(Paint.FILTER_BITMAP_FLAG))
        val n = LADO_DETECTOR * LADO_DETECTOR
        val px = IntArray(n)
        tela.getPixels(px, 0, LADO_DETECTOR, 0, 0, LADO_DETECTOR, LADO_DETECTOR)
        val v = FloatArray(3 * n)
        for (i in 0 until n) {
            val c = px[i]
            v[i] = (c shr 16 and 255) / 255f
            v[n + i] = (c shr 8 and 255) / 255f
            v[2 * n + i] = (c and 255) / 255f
        }
        val forma = longArrayOf(1, 3, LADO_DETECTOR.toLong(), LADO_DETECTOR.toLong())
        return OnnxTensor.createTensor(OrtEnvironment.getEnvironment(), FloatBuffer.wrap(v), forma).use { entrada ->
            modelo.run(mapOf("images" to entrada)).use { r ->
                val notas = (r.get("notas").get() as OnnxTensor).floatBuffer
                val caixas = (r.get("caixas").get() as OnnxTensor).floatBuffer // cx, cy, largura, altura
                (0 until notas.remaining()).filter { notas.get(it) >= minima }.map { i ->
                    val cx = caixas.get(i * 4)
                    val cy = caixas.get(i * 4 + 1)
                    val w = caixas.get(i * 4 + 2)
                    val h = caixas.get(i * 4 + 3)
                    RectF(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)
                }
            }
        }
    }
}
