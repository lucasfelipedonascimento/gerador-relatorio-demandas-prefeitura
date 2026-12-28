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

/**
 * Acha rostos (YuNet) e os transforma em mosaico antes de a foto ser gravada.
 * Mesmas regras do PWA (public/js/ia-worker.js). Se falhar, lança: foto sem passar por aqui não é salva.
 */
object Rostos {
    private var sessao: OrtSession? = null

    /** Cópia da foto com os rostos borrados. */
    @Synchronized
    fun borrar(context: Context, foto: Bitmap): Bitmap {
        val caixas = achar(context, foto)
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
        val modelo = sessao ?: ambiente.createSession(context.assets.open("rosto.onnx").use { it.readBytes() })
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
}
