package br.ruaemdia.mapeamento

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.sqrt

val TIPOS = linkedMapOf(
    "buraco" to "Buraco",
    "rachadura" to "Rachadura",
    "lixo" to "Lixo",
    "entulho" to "Entulho",
    "mato" to "Mato alto",
    "bueiro" to "Bueiro",
    "iluminacao" to "Iluminação",
    "faixa" to "Faixa apagada",
    "linha" to "Linha apagada",
    "ciclofaixa" to "Ciclofaixa apagada",
    "lombada" to "Lombada apagada",
    "semaforo" to "Novo semáforo",
    "sinalizacao" to "Nova sinalização",
    "pichacao" to "Pichação",
    "placa" to "Placa vandalizada",
    "calcamento" to "Sem calçamento",
    "calcada" to "Calçada",
    "poda" to "Poda/galhos",
    "alagamento" to "Alagamento",
    "esgoto" to "Vazamento/esgoto",
)

fun metros(aLat: Double, aLon: Double, bLat: Double, bLon: Double): Double {
    val x = (aLon - bLon) * cos(Math.toRadians(aLat))
    return hypot(aLat - bLat, x) * 111195
}

/**
 * Quando a rua é a divisa entre dois bairros e o GPS não deixa ter certeza do lado,
 * [outroBairro] guarda o bairro da calçada da frente (com CEP e número de lá) para a pessoa confirmar.
 */
data class Endereco(
    val rua: String, val numero: Int, val bairro: String, val cep: String,
    val outroBairro: String = "", val outroCep: String = "", val outroNumero: Int = 0,
) {
    val cepFormatado get() = if (cep.length == 8) "${cep.take(5)}-${cep.drop(5)}" else cep
}

/** GPS -> rua, bairro e CEP, sem internet. Base: CNEFE / Censo 2022 (IBGE), a mesma do PWA. */
class Enderecos(context: Context) {
    private val meta = JSONObject(context.assets.open("enderecos.json").bufferedReader().use { it.readText() })
    private val ruas = meta.getJSONArray("ruas")
    private val lat0 = meta.getInt("lat0")
    private val lon0 = meta.getInt("lon0")

    // blocos de 4 números de 16 bits sem sinal: latitude, longitude, rua, número
    private val p: CharArray = context.assets.open("enderecos.bin").use { it.readBytes() }.let { bytes ->
        val c = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN).asCharBuffer()
        CharArray(c.remaining()).also { c.get(it) }
    }

    /**
     * O imóvel mais próximo dá rua, número, bairro e CEP. Com a [precisao] do GPS (m), vê se a rua divide
     * bairros e se o imóvel mais próximo do outro bairro está quase à mesma distância: então o GPS não dá
     * certeza do lado e o endereço traz o bairro da calçada da frente, para a pessoa confirmar.
     * Sem precisão (ponto arrastado no mapa), o ponto é tido como exato.
     */
    fun buscar(lat: Double, lon: Double, precisao: Float = 0f): Endereco? {
        val la = lat * 1e5 - lat0
        val lo = lon * 1e5 - lon0
        val cos = cos(Math.toRadians(lat))
        val faixa = RAIO_MAX / METROS_POR_UNIDADE
        val divisa = (RAIO_DIVISA / METROS_POR_UNIDADE).let { it * it }
        val n = p.size / 4

        var a = 0
        var b = n // busca binária: primeiro ponto dentro da faixa de latitude
        while (a < b) {
            val m = (a + b) / 2
            if (p[m * 4].code < la - faixa) a = m + 1 else b = m
        }
        var melhor = -1
        var menor = Double.MAX_VALUE
        val vizinhos = ArrayList<Pair<Int, Double>>() // índice e distância²
        var i = a
        while (i < n && p[i * 4].code <= la + faixa) {
            val dx = (p[i * 4 + 1].code - lo) * cos
            val dy = p[i * 4].code - la
            val d = dx * dx + dy * dy
            if (d < menor) {
                menor = d
                melhor = i
            }
            if (d <= divisa) vizinhos.add(i to d)
            i++
        }
        val distancia = sqrt(menor) * METROS_POR_UNIDADE
        if (melhor < 0 || distancia > RAIO_MAX) return null
        val e = endereco(melhor, distancia)
        if (precisao <= 0f) return e

        val mesmaRua = vizinhos.filter { (j) -> ruas.getJSONArray(p[j * 4 + 2].code).getString(0) == e.rua }
            .map { (j, d) -> Triple(j, chave(ruas.getJSONArray(p[j * 4 + 2].code).getString(2)), sqrt(d) * METROS_POR_UNIDADE) }
        val meu = chave(e.bairro)
        val conta = mesmaRua.groupingBy { it.second }.eachCount()
        val outro = mesmaRua.filter { it.second != meu && (conta[it.second] ?: 0) >= FILEIRA_MIN }.minByOrNull { it.third }
        if (outro == null || outro.third - distancia >= precisao) return e
        val o = endereco(outro.first, outro.third)
        return e.copy(outroBairro = o.bairro, outroCep = o.cep, outroNumero = o.numero)
    }

    private fun endereco(i: Int, distancia: Double): Endereco {
        val r = ruas.getJSONArray(p[i * 4 + 2].code)
        val numero = if (distancia <= RAIO_NUMERO) p[i * 4 + 3].code else 0
        return Endereco(r.getString(0), numero, r.getString(2), r.getString(1))
    }

    /** A base tem o mesmo bairro escrito de dois jeitos ("Mucumagro" e "Mucu Magro"). */
    private fun chave(bairro: String) =
        Normalizer.normalize(bairro, Normalizer.Form.NFD).lowercase().replace(Regex("[^a-z0-9]"), "")

    private companion object {
        const val RAIO_MAX = 150.0
        const val RAIO_NUMERO = 40.0
        const val RAIO_DIVISA = 60.0 // m: imóveis da mesma rua olhados para ver se ela divide bairros
        const val FILEIRA_MIN = 3 // imóveis do outro bairro para contar como divisa (um só costuma ser erro da base)
        const val METROS_POR_UNIDADE = 1.11195
    }
}

data class Registro(
    val id: String,
    var tipo: String,
    var conf: Float,
    val t: Long,
    var lat: Double?,
    var lon: Double?,
    var endereco: Endereco?,
    val origem: String,
    var obs: String = "",
    var incluir: Boolean = true,
    var versao: Int = 0, // muda quando a foto é borrada: a tela não mostra a antiga guardada na memória
    var tipoIA: String? = null, // o que a IA disse, antes de qualquer correção
    var caixa: List<Float>? = null, // x, y, largura e altura (0 a 1) do que a IA marcou
    var outras: List<List<Float>> = emptyList(), // as demais do mesmo tipo na mesma foto, no formato de caixa
    var tinta: List<Float>? = null, // tinta que resta na faixa de pedestre (0 a 1): média das listras, a pior delas, a nota de gasta do classificador, quantas sumiram e se há listra longe demais
    var antigo: Boolean = false, // gravado antes da cópia limpa: a foto da IA pode ter o contorno
    var urgente: Boolean = false,
    var escola: Boolean = false, // perto de escola ou hospital
    var resolvido: Long = 0, // quando foi marcado como resolvido; 0 = em aberto
    var junto: String = "", // id do registro principal, quando é mais uma foto do mesmo problema
    var orgao: String = "", // destino escolhido na revisão; vazio = o sugerido pelo GPS
    // lombada achada pela IA: "conferir" até a pessoa dizer, na revisão, se a pintura está "apagada" ou "boa"
    var pintura: String = "",
    // a pessoa disse que a IA errou e que não é problema: "material" (de obra) ou "nada"; fica fora do documento
    var naoE: String = "",
    var rumo: Double? = null, // para onde a pessoa ia, em graus; null = parada, sem certeza ou ponto arrastado no mapa
) {
    fun foto(context: Context) = File(context.filesDir, if (versao == 0) "fotos/$id.jpg" else "fotos/$id-$versao.jpg")

    /** Cópia sem o contorno desenhado, para treinar a IA; só existe quando há caixa. */
    fun limpa(context: Context) = File(context.filesDir, "fotos/$id-limpa.jpg")

    /** A medição de tinta da faixa ou o contorno do problema, transparente, para mostrar por cima da foto. */
    fun marca(context: Context) = File(context.filesDir, "fotos/$id-tinta.png")
}

fun diaDe(t: Long): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(t))

/** Lista guardada no aparelho: um JSON e uma foto por registro. */
object Registros {
    private var lista: MutableList<Registro>? = null

    private fun arquivo(context: Context) = AtomicFile(File(context.filesDir, "registros.json"))

    @Synchronized
    fun todos(context: Context): List<Registro> = carregar(context).toList()

    private fun carregar(context: Context): MutableList<Registro> = lista ?: run {
        val lida = mutableListOf<Registro>()
        val f = arquivo(context)
        if (f.baseFile.exists()) {
            val a = JSONArray(String(f.readFully()))
            for (i in 0 until a.length()) lida.add(deJson(a.getJSONObject(i)))
        }
        lida.also { lista = it }
    }

    /** Grava um registro novo ou atualiza o que já existe; a foto é opcional na atualização. */
    @Synchronized
    fun salvar(context: Context, registro: Registro, foto: Bitmap, limpa: Bitmap? = null, marca: Bitmap? = null) {
        val destino = registro.foto(context)
        destino.parentFile?.mkdirs()
        destino.outputStream().use { foto.compress(Bitmap.CompressFormat.JPEG, 75, it) }
        if (limpa != null) registro.limpa(context).outputStream().use { limpa.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        if (marca != null) registro.marca(context).outputStream().use { marca.compress(Bitmap.CompressFormat.PNG, 100, it) }
        else registro.marca(context).delete() // foto trocada: o desenho da antiga não serve
        val l = carregar(context)
        if (l.none { it.id == registro.id }) l.add(registro)
        gravar(context, l)
    }

    /** Substitui a foto por uma alterada e apaga a anterior. */
    @Synchronized
    fun trocarFoto(context: Context, id: String, mudar: (Bitmap) -> Bitmap) {
        val l = carregar(context)
        val registro = l.firstOrNull { it.id == id } ?: return
        val antiga = registro.foto(context)
        val nova = mudar(BitmapFactory.decodeFile(antiga.path) ?: error("Foto ilegível."))
        registro.versao++
        registro.foto(context).outputStream().use { nova.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        gravar(context, l)
        antiga.delete()
        // o que foi borrado também precisa sumir da cópia limpa
        val limpa = registro.limpa(context)
        if (limpa.exists()) {
            val borrada = mudar(BitmapFactory.decodeFile(limpa.path) ?: return)
            limpa.outputStream().use { borrada.compress(Bitmap.CompressFormat.JPEG, 85, it) }
        }
    }

    /** Correções feitas na revisão. */
    @Synchronized
    fun editar(context: Context, id: String, mudar: (Registro) -> Unit) {
        val l = carregar(context)
        mudar(l.firstOrNull { it.id == id } ?: return)
        gravar(context, l)
    }

    @Synchronized
    fun apagar(context: Context, id: String) {
        val l = carregar(context)
        val registro = l.firstOrNull { it.id == id } ?: return
        l.remove(registro)
        gravar(context, l)
        registro.foto(context).delete()
        registro.limpa(context).delete()
        registro.marca(context).delete()
        val dia = diaDe(registro.t)
        if (l.none { diaDe(it.t) == dia }) Leituras.apagar(context, dia)
    }

    @Synchronized
    fun apagarTudo(context: Context) {
        File(context.filesDir, "fotos").deleteRecursively()
        Percursos.apagar(context)
        Leituras.apagarTudo(context)
        lista = mutableListOf()
        gravar(context, emptyList())
    }

    private fun gravar(context: Context, l: List<Registro>) {
        val texto = JSONArray(l.map { paraJson(it) }).toString()
        val f = arquivo(context)
        val saida = f.startWrite()
        try {
            saida.write(texto.toByteArray())
            f.finishWrite(saida)
        } catch (e: Exception) {
            f.failWrite(saida)
            throw e
        }
    }

    private fun paraJson(r: Registro) = JSONObject()
        .put("id", r.id).put("tipo", r.tipo).put("conf", r.conf.toDouble()).put("t", r.t)
        .put("lat", r.lat).put("lon", r.lon).put("origem", r.origem)
        .put("obs", r.obs).put("incluir", r.incluir).put("versao", r.versao)
        .put("tipoIA", r.tipoIA).put("caixa", r.caixa?.let { c -> JSONArray(c.map { it.toDouble() }) })
        .put("outras", caixasEmJson(r.outras)).put("tinta", r.tinta?.let { l -> JSONArray(l.map { it.toDouble() }) })
        .put("antigo", r.antigo)
        .put("urgente", r.urgente).put("escola", r.escola).put("resolvido", r.resolvido).put("junto", r.junto).put("orgao", r.orgao)
        .put("pintura", r.pintura).put("naoE", r.naoE).put("rumo", r.rumo)
        .put("endereco", r.endereco?.let {
            JSONObject().put("rua", it.rua).put("numero", it.numero).put("bairro", it.bairro).put("cep", it.cep)
                .apply { if (it.outroBairro.isNotEmpty()) put("outroBairro", it.outroBairro).put("outroCep", it.outroCep).put("outroNumero", it.outroNumero) }
        })

    private fun numeros(c: JSONArray) = List(c.length()) { c.getDouble(it).toFloat() }

    private fun deJson(o: JSONObject) = Registro(
        o.getString("id"), o.getString("tipo"), o.getDouble("conf").toFloat(), o.getLong("t"),
        if (o.has("lat")) o.getDouble("lat") else null,
        if (o.has("lon")) o.getDouble("lon") else null,
        o.optJSONObject("endereco")?.let {
            Endereco(
                it.getString("rua"), it.getInt("numero"), it.getString("bairro"), it.getString("cep"),
                it.optString("outroBairro"), it.optString("outroCep"), it.optInt("outroNumero"),
            )
        },
        o.getString("origem"),
        o.optString("obs"),
        o.optBoolean("incluir", true),
        o.optInt("versao"),
        if (o.has("tipoIA")) o.getString("tipoIA") else null,
        o.optJSONArray("caixa")?.let(::numeros),
        o.optJSONArray("outras")?.let { l -> List(l.length()) { numeros(l.getJSONArray(it)) } }.orEmpty(),
        o.optJSONArray("tinta")?.let(::numeros),
        o.optBoolean("antigo", !o.has("antigo")),
        o.optBoolean("urgente"),
        o.optBoolean("escola"),
        o.optLong("resolvido"),
        o.optString("junto"),
        o.optString("orgao"),
        o.optString("pintura"),
        o.optString("naoE"),
        if (o.has("rumo")) o.getDouble("rumo") else null,
    )
}

private fun caixasEmJson(caixas: List<List<Float>>) = JSONArray(caixas.map { c -> JSONArray(c.map { it.toDouble() }) })

/** Zip com as fotos de um dia, o que foi corrigido e o tempo de cada leitura, para treinar e acelerar a IA. Não leva endereço nem coordenadas. */
fun exportarDia(context: Context, dia: String): File {
    val registros = Registros.todos(context).filter { diaDe(it.t) == dia }
    check(registros.isNotEmpty()) { "Nada para exportar." }
    val destino = File(context.cacheDir, "rua-em-dia-fotos-$dia.zip")
    val dados = JSONArray()
    ZipOutputStream(destino.outputStream().buffered()).use { zip ->
        for (r in registros) {
            val foto = r.limpa(context).takeIf { it.exists() } ?: r.foto(context)
            if (!foto.exists()) continue
            val nome = "fotos/${r.id}.jpg"
            zip.putNextEntry(ZipEntry(nome))
            foto.inputStream().use { it.copyTo(zip) }
            zip.closeEntry()
            dados.put(
                JSONObject().put("foto", nome).put("quando", r.t).put("origem", r.origem)
                    .put("tipoIA", r.tipoIA ?: JSONObject.NULL).put("tipo", r.tipo)
                    .put("confianca", r.conf.toDouble())
                    .put("caixa", r.caixa?.let { c -> JSONArray(c.map { it.toDouble() }) } ?: JSONObject.NULL)
                    .put("outras", caixasEmJson(r.outras))
                    .put("tinta", r.tinta?.let { l -> JSONArray(l.take(4).map { it.toDouble() }) } ?: JSONObject.NULL)
                    .put("incluir", r.incluir).put("obs", r.obs).put("junto", r.junto).put("pintura", r.pintura).put("naoE", r.naoE)
                    // registros antigos da IA só têm a foto com o contorno amarelo desenhado
                    .put("contorno", r.antigo && r.origem == "ia"),
            )
        }
        zip.putNextEntry(ZipEntry("dados.json"))
        zip.write(dados.toString(1).toByteArray())
        zip.closeEntry()
        val leituras = Leituras.doDia(context, dia)
        val aparelho = JSONObject().put("app", "android").put("modelo", "${Build.MANUFACTURER} ${Build.MODEL}").put("android", Build.VERSION.RELEASE)
            .put("nucleos", Runtime.getRuntime().availableProcessors())
        zip.putNextEntry(ZipEntry("leituras.json"))
        zip.write(
            JSONObject().put("aparelho", aparelho).put("resumo", resumir(leituras)?.let { JSONObject(it.paraMapa()) } ?: JSONObject.NULL)
                .put("leituras", JSONArray(leituras.map(Leituras::paraJson))).toString(1).toByteArray(),
        )
        zip.closeEntry()
    }
    return destino
}

/** O caminho percorrido em cada mapeamento, para desenhar no mapa. */
object Percursos {
    private fun arquivo(context: Context) = AtomicFile(File(context.filesDir, "percursos.json"))

    private fun ler(context: Context): JSONArray {
        val f = arquivo(context)
        return if (f.baseFile.exists()) JSONArray(String(f.readFully())) else JSONArray()
    }

    @Synchronized
    fun adicionar(context: Context, sessao: Long, lat: Double, lon: Double, passo: Double) {
        val todos = ler(context)
        var atual = todos.optJSONObject(todos.length() - 1)
        if (atual == null || atual.getLong("sessao") != sessao) {
            atual = JSONObject().put("sessao", sessao).put("pontos", JSONArray())
            todos.put(atual)
        }
        val pontos = atual.getJSONArray("pontos")
        val ultimo = pontos.optJSONArray(pontos.length() - 1)
        if (ultimo != null && metros(ultimo.getDouble(1), ultimo.getDouble(0), lat, lon) < passo) return
        pontos.put(JSONArray().put(lon).put(lat))
        val f = arquivo(context)
        val saida = f.startWrite()
        try {
            saida.write(todos.toString().toByteArray())
            f.finishWrite(saida)
        } catch (e: Exception) {
            f.failWrite(saida)
        }
    }

    /** Uma lista de [lon, lat] por mapeamento iniciado no dia. */
    @Synchronized
    fun doDia(context: Context, dia: String): List<List<List<Double>>> {
        val todos = ler(context)
        return (0 until todos.length()).map { todos.getJSONObject(it) }
            .filter { diaDe(it.getLong("sessao")) == dia }
            .map { s ->
                val p = s.getJSONArray("pontos")
                (0 until p.length()).map { i -> listOf(p.getJSONArray(i).getDouble(0), p.getJSONArray(i).getDouble(1)) }
            }
    }

    fun apagar(context: Context) = arquivo(context).delete()
}
