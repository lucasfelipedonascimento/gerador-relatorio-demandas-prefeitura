package br.ruaemdia.mapeamento

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import kotlin.math.ceil
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** Uma leitura da IA. [t]: quando começou; [vel] em m/s; [bateria] em °C; [modelos]: o tempo de cada um, em ms. */
class Leitura(val t: Long, val ms: Int, val vel: Double?, val bateria: Double?, val modelos: Map<String, Int>, val achados: List<String>)

/** As contas de um dia; as mesmas do PWA (js/leituras.js). */
class ResumoLeituras(
    val leituras: Int, val mediaMs: Int, val medianaMs: Int, val noventaMs: Int, val maiorMs: Int,
    val entreLeiturasMs: Int?, val metrosEntreLeituras: Double?, val comecoMs: Int?, val fimMs: Int?,
    val modelos: Map<String, Triple<Int, Int, Int>>, // fotos, média e o que 9 em cada 10 não passam
)

private const val SEGUIDAS = 10_000L // ms: intervalo maior que isso é pausa, não leitura lenta
private const val TRECHO = 5 * 60 * 1000L // ms: começo e fim do mapeamento, para ver se o calor deixa o aparelho lento
private const val ANDANDO = 2.0 // m/s

private fun media(v: List<Int>) = if (v.isEmpty()) null else v.average().roundToInt()

/** O valor que [parte] das leituras não passa (0,5: a do meio; 0,9: só 1 em cada 10 demora mais). */
private fun ate(v: List<Int>, parte: Double) = v.sorted()[ceil(v.size * parte).toInt() - 1]

fun resumir(lista: List<Leitura>): ResumoLeituras? {
    if (lista.isEmpty()) return null
    val ms = lista.map { it.ms }
    val entre = ArrayList<Int>()
    val metros = ArrayList<Double>()
    for ((antes, l) in lista.zipWithNext()) {
        val d = l.t - antes.t
        if (d <= 0 || d > SEGUIDAS) continue
        entre.add(d.toInt())
        if (l.vel != null && l.vel >= ANDANDO) metros.add(l.vel * d / 1000)
    }
    val inicio = lista.first().t
    val fim = lista.last().t
    return ResumoLeituras(
        lista.size, media(ms)!!, ate(ms, 0.5), ate(ms, 0.9), ms.max(),
        media(entre), if (metros.isEmpty()) null else (metros.average() * 10).roundToLong() / 10.0,
        media(lista.filter { it.t - inicio <= TRECHO }.map { it.ms }), media(lista.filter { fim - it.t <= TRECHO }.map { it.ms }),
        lista.flatMap { it.modelos.entries }.groupBy({ it.key }, { it.value }).toSortedMap()
            .mapValues { (_, v) -> Triple(v.size, media(v)!!, ate(v, 0.9)) },
    )
}

/** O tempo de cada leitura, um arquivo por dia, uma linha por foto. Não guarda lugar nem foto. */
object Leituras {
    private const val DIAS = 30L

    private fun pasta(context: Context) = File(context.filesDir, "leituras")
    private fun arquivo(context: Context, dia: String) = File(pasta(context), "$dia.jsonl")

    @Synchronized
    fun guardar(context: Context, l: Leitura) {
        pasta(context).mkdirs()
        arquivo(context, diaDe(l.t)).appendText(paraJson(l).toString() + "\n")
    }

    @Synchronized
    fun doDia(context: Context, dia: String): List<Leitura> {
        val f = arquivo(context, dia)
        // a última linha pode ter ficado pela metade se o aparelho desligou
        return if (f.exists()) f.readLines().mapNotNull { runCatching { deJson(JSONObject(it)) }.getOrNull() } else emptyList()
    }

    @Synchronized fun apagar(context: Context, dia: String) { arquivo(context, dia).delete() }
    @Synchronized fun apagarTudo(context: Context) { pasta(context).deleteRecursively() }

    @Synchronized
    fun apagarAntigas(context: Context) {
        val limite = System.currentTimeMillis() - DIAS * 24 * 60 * 60 * 1000
        pasta(context).listFiles()?.filter { it.lastModified() < limite }?.forEach { it.delete() }
    }

    fun paraJson(l: Leitura): JSONObject = JSONObject().put("t", l.t).put("ms", l.ms).put("vel", l.vel).put("bateria", l.bateria)
        .put("modelos", JSONObject(l.modelos)).put("achados", JSONArray(l.achados))

    private fun deJson(o: JSONObject): Leitura {
        val m = o.getJSONObject("modelos")
        val a = o.getJSONArray("achados")
        return Leitura(
            o.getLong("t"), o.getInt("ms"), if (o.has("vel")) o.getDouble("vel") else null, if (o.has("bateria")) o.getDouble("bateria") else null,
            m.keys().asSequence().associateWith { m.getInt(it) }, List(a.length()) { a.getString(it) },
        )
    }
}

/** No formato que a tela e o arquivo exportado usam. */
fun ResumoLeituras.paraMapa(): Map<String, Any?> = mapOf(
    "leituras" to leituras, "mediaMs" to mediaMs, "medianaMs" to medianaMs, "noventaMs" to noventaMs, "maiorMs" to maiorMs,
    "entreLeiturasMs" to entreLeiturasMs, "metrosEntreLeituras" to metrosEntreLeituras, "comecoMs" to comecoMs, "fimMs" to fimMs,
    "modelos" to modelos.mapValues { (_, v) -> mapOf("fotos" to v.first, "mediaMs" to v.second, "noventaMs" to v.third) },
)
