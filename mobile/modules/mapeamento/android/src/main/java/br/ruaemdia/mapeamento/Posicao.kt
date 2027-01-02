package br.ruaemdia.mapeamento

import android.location.Location
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Onde um problema foi registrado: a média das últimas leituras boas do GPS, em vez de uma só.
 * [precisao] é o erro provável da média, em metros. [rumo] é para onde a pessoa vai, em graus a partir
 * do norte; null se está parada ou sem certeza. As mesmas regras do PWA (js/posicao.js).
 */
class Onde(val lat: Double, val lon: Double, val precisao: Float, val rumo: Double?)

object Gps {
    private const val JANELA_MEDIA = 5_000L // ms: leituras que entram na média
    private const val PRECISAO_MEDIA = 25f // m: leituras piores ficam fora da média
    private const val MANTER = 10_000L // ms: o que fica guardado
    private const val METROS_POR_GRAU = 111195.0
    private const val VEL_RUMO = 1.5f // m/s: daqui para cima a direção que o GPS dá é confiável
    private const val ANDOU = 8.0 // m: a pé, a direção sai do caminho feito nos últimos segundos

    private val leituras = ArrayDeque<Location>()

    @Synchronized fun limpar() = leituras.clear()

    @Synchronized fun guardar(l: Location) {
        leituras.addLast(l)
        while (leituras.isNotEmpty() && idade(leituras.first(), l.elapsedRealtimeNanos) > MANTER) leituras.removeFirst()
    }

    /**
     * Média das leituras dos últimos segundos, cada uma levada para a frente pelo quanto
     * a pessoa andou desde então (no carro, a média pura ficaria para trás).
     */
    @Synchronized fun onde(agoraNanos: Long): Onde? {
        val ultima = leituras.lastOrNull() ?: return null
        val boas = leituras.filter { idade(it, agoraNanos) <= JANELA_MEDIA && it.accuracy <= PRECISAO_MEDIA }
        var lat = ultima.latitude
        var lon = ultima.longitude
        var precisao = ultima.accuracy
        if (boas.isNotEmpty()) {
            var soma = 0.0; var sLat = 0.0; var sLon = 0.0; var sPrec = 0.0
            for (b in boas) {
                val (la, lo) = adiantar(b, idade(b, agoraNanos) / 1000.0)
                val w = 1.0 / (b.accuracy.toDouble().coerceAtLeast(1.0).let { it * it })
                soma += w; sLat += w * la; sLon += w * lo; sPrec += w * b.accuracy
            }
            lat = sLat / soma
            lon = sLon / soma
            // leituras seguidas erram parecido: a média melhora, mas não na proporção do número de leituras
            precisao = max(3.0, sPrec / soma / sqrt(min(boas.size, 4).toDouble())).toFloat()
        }
        return Onde(lat, lon, precisao, direcao(leituras.filter { idade(it, agoraNanos) <= MANTER }))
    }

    private fun direcao(leituras: List<Location>): Double? {
        val a = leituras.firstOrNull() ?: return null
        val b = leituras.last()
        if (b.hasSpeed() && b.hasBearing() && b.speed >= VEL_RUMO) return b.bearing.toDouble()
        val y = (b.latitude - a.latitude) * METROS_POR_GRAU
        val x = (b.longitude - a.longitude) * METROS_POR_GRAU * cos(Math.toRadians(b.latitude))
        if (hypot(x, y) < maxOf(ANDOU, a.accuracy.toDouble(), b.accuracy.toDouble())) return null
        return (Math.toDegrees(atan2(x, y)) + 360) % 360
    }

    private fun idade(l: Location, agoraNanos: Long) = (agoraNanos - l.elapsedRealtimeNanos) / 1_000_000

    private fun adiantar(l: Location, segundos: Double): Pair<Double, Double> {
        if (!l.hasSpeed() || !l.hasBearing() || l.speed < 0.5f || segundos <= 0) return l.latitude to l.longitude
        val d = l.speed * segundos
        val rumo = Math.toRadians(l.bearing.toDouble())
        val dLat = d * cos(rumo) / METROS_POR_GRAU
        val dLon = d * sin(rumo) / (METROS_POR_GRAU * cos(Math.toRadians(l.latitude)))
        return (l.latitude + dLat) to (l.longitude + dLon)
    }
}
