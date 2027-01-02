package br.ruaemdia.mapeamento

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private const val LADO_MARCA = 960f // maior lado do desenho
private val TEM = 0xA55FCF6A.toInt()
private val FALTA = 0xA5C0179B.toInt()
private val CONTORNO = 0xFF005AFF.toInt()

/**
 * Uma faixa de pedestre já medida no recorte, com o que é preciso para levá-la até o outro lado da rua.
 * A conta é demorada: [completar] roda fora da thread da IA, que não espera por ela.
 */
class FaixaAMedir private constructor(
    private val claro: ByteArray, private val w: Int, private val h: Int, private val alto: Double, private val escala: Double,
    private val recorte: DoubleArray, private val pintura: FloatArray, private val tinta: Tinta, private val conf: Float,
    private val outras: List<Ia.Parte>,
) {
    /** A faixa com a medição e o desenho da rua inteira. Nulo: vale a medição do recorte. */
    fun completar(): Achado? {
        val listras = completarFaixa(claro, w, h, tinta.grade ?: return null, recorte, alto, escala, Piso(pintura, w, h)) ?: return null
        val faltam = listras.count { it.sumiu }
        if (faltam > tinta.faltam && faltam < SUMIDAS) return null // uma só que o recorte não viu faltar: pouco para acreditar
        val cantos = listras.flatMap { it.cantos }
        val x0 = max(0.0, cantos.minOf { it[0] })
        val x1 = min(w.toDouble(), cantos.maxOf { it[0] })
        val y0 = max(0.0, cantos.minOf { it[1] })
        val y1 = min(h.toDouble(), cantos.maxOf { it[1] })
        val topo = alto - h
        val medida = Tinta(
            listras.map { it.tinta }.average().toFloat(), listras.minOf { it.tinta }.toFloat(), listras.size, tinta.mapa, tinta.gasta, faltam,
        )
        val caixa = RectF((x0 / w).toFloat(), ((topo + y0) / alto).toFloat(), (x1 / w).toFloat(), ((topo + y1) / alto).toFloat())
        return Achado("faixa", conf, caixa, tinta = medida, marca = desenhar(listras))
    }

    private fun desenhar(listras: List<ListraInteira>): Bitmap {
        val cores = IntArray(w * h)
        for (l in listras) for (j in l.i.indices) cores[l.i[j]] = if (l.tem?.get(j) == true) TEM else FALTA
        val quadrado = Bitmap.createBitmap(cores, w, h, Bitmap.Config.ARGB_8888).copy(Bitmap.Config.ARGB_8888, true)
        val traco = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            color = CONTORNO
            strokeWidth = max(2f, w / 400f)
        }
        Canvas(quadrado).run {
            for (l in listras) {
                val p = Path()
                l.cantos.forEachIndexed { i, (x, y) -> if (i == 0) p.moveTo(x.toFloat(), y.toFloat()) else p.lineTo(x.toFloat(), y.toFloat()) }
                p.close()
                drawPath(p, traco)
            }
        }
        val esc = min(1f, LADO_MARCA / max(w.toDouble(), alto).toFloat())
        val marca = Bitmap.createBitmap((w * esc).roundToInt(), (alto * esc).roundToInt(), Bitmap.Config.ARGB_8888)
        val suave = Paint(Paint.FILTER_BITMAP_FLAG)
        Canvas(marca).run {
            for (o in outras) { // as demais faixas gastas da foto ficam com a medição do recorte
                val k = (escala * esc).toFloat()
                val r = o.recorte
                drawBitmap(Bitmap.createBitmap(pintar(o.mapa), N, N, Bitmap.Config.ARGB_8888), null, RectF(r.left * k, r.top * k, r.right * k, r.bottom * k), suave)
            }
            drawBitmap(quadrado, null, RectF(0f, ((alto - h) * esc).toFloat(), w * esc, (alto * esc).toFloat()), suave)
        }
        return marca
    }

    companion object {
        /** Guarda o quadrado de baixo da foto na escala em que FaixaInteira.kt trabalha. */
        fun de(img: Bitmap, pintura: FloatArray, tinta: Tinta, recorte: Rect, conf: Float, outras: List<Ia.Parte>): FaixaAMedir {
            val lado = min(img.width, img.height)
            val topo = img.height - lado
            val escala = max(1.0, LADO_MINIMO / lado.toDouble())
            val w = (img.width * escala).roundToInt()
            val h = (lado * escala).roundToInt()
            val tela = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            Canvas(tela).drawBitmap(img, Rect(0, topo, img.width, img.height), Rect(0, 0, w, h), Paint(Paint.FILTER_BITMAP_FLAG))
            val px = IntArray(w * h)
            tela.getPixels(px, 0, w, 0, 0, w, h)
            val claro = ByteArray(w * h) { min(px[it] shr 16 and 255, min(px[it] shr 8 and 255, px[it] and 255)).toByte() }
            val r = doubleArrayOf(recorte.left * escala, (recorte.top - topo) * escala, recorte.right * escala, (recorte.bottom - topo) * escala)
            return FaixaAMedir(claro, w, h, img.height * escala, escala, r, pintura, tinta, conf, outras)
        }
    }
}
