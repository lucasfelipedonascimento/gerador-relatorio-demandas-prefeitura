package br.ruaemdia.mapeamento

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.RectF
import android.net.Uri
import android.os.BatteryManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.UUID

/** Ponte entre a tela em React Native e o serviço de mapeamento. */
class MapeamentoModule : Module() {
    private val context: Context
        get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

    private var enderecos: Enderecos? = null

    override fun definition() = ModuleDefinition {
        Name("Mapeamento")

        // o serviço conta à parte as análises feitas com o app fora da tela
        OnCreate { Estado.appVisivel = true }
        OnActivityEntersForeground { Estado.appVisivel = true }
        OnActivityEntersBackground { Estado.appVisivel = false }

        Function("podeSobrepor") { Settings.canDrawOverlays(context) }

        Function("abrirAjustesDeSobreposicao") {
            context.startActivity(
                Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            )
        }

        // só funciona com a tela do app aberta: é regra do Android para a câmera
        AsyncFunction("iniciar") {
            ContextCompat.startForegroundService(context, Intent(context, MapeamentoService::class.java))
            Unit
        }

        Function("encerrar") {
            context.stopService(Intent(context, MapeamentoService::class.java))
            Unit
        }

        AsyncFunction("estado") {
            mapOf(
                "rodando" to Estado.rodando,
                "situacao" to Estado.situacao(),
                "rua" to Estado.endereco?.rua,
                "analises" to Estado.analises,
                "foraDaTela" to Estado.analisesForaDaTela,
                "msUltima" to Estado.msUltima.toInt(),
                "temperatura" to temperaturaDaBateria(context),
                "pausado" to Estado.pausado,
                "gpsBom" to Estado.gpsBom(),
                "problemas" to Estado.encontradas,
                "bairro" to Estado.endereco?.bairro,
                "cep" to Estado.endereco?.cep,
                "destaques" to Estado.destaques.filter { SystemClock.elapsedRealtime() - it.quando < DURACAO_DESTAQUE }.map {
                    mapOf(
                        "tipo" to it.tipo,
                        "proporcao" to it.proporcao,
                        "marca" to it.marca?.let { f -> Uri.fromFile(f).toString() },
                        "caixas" to it.caixas.map { c -> listOf(c.left.toDouble(), c.top.toDouble(), c.width().toDouble(), c.height().toDouble()) },
                    )
                },
            )
        }

        AsyncFunction("registros") {
            Registros.todos(context).asReversed().map { r ->
                mapOf(
                    "id" to r.id,
                    "tipo" to r.tipo,
                    "confianca" to r.conf.toDouble(),
                    "quando" to r.t.toDouble(),
                    "lat" to r.lat,
                    "lon" to r.lon,
                    "rumo" to r.rumo,
                    "rua" to (r.endereco?.rua ?: ""),
                    "numero" to (r.endereco?.numero ?: 0),
                    "bairro" to (r.endereco?.bairro ?: ""),
                    "cep" to (r.endereco?.cep ?: ""),
                    "outroBairro" to (r.endereco?.outroBairro ?: ""),
                    "outroCep" to (r.endereco?.outroCep ?: ""),
                    "outroNumero" to (r.endereco?.outroNumero ?: 0),
                    "manual" to (r.origem != "ia"),
                    "obs" to r.obs,
                    "incluir" to r.incluir,
                    "urgente" to r.urgente,
                    "escola" to r.escola,
                    "resolvido" to r.resolvido.toDouble(),
                    "junto" to r.junto,
                    "orgao" to r.orgao,
                    "pintura" to r.pintura,
                    "naoE" to r.naoE,
                    "tipoIA" to r.tipoIA,
                    "foto" to Uri.fromFile(r.foto(context)).toString(),
                    "tinta" to r.tinta?.let { t -> 
                        mapOf(
                            "media" to t[0].toDouble(), "pior" to t[1].toDouble(), "faixas" to 1 + r.outras.size,
                            "faltam" to (t.getOrNull(3) ?: 0f).toInt(), "longe" to (t.getOrNull(4) == 1f),
                        )
                    },
                    "marca" to r.marca(context).takeIf { it.exists() }?.let { Uri.fromFile(it).toString() },
                )
            }
        }

        // só muda os campos enviados; com o mapeamento ligado o serviço ainda usa os registros
        AsyncFunction("atualizarRegistro") { id: String, m: Map<String, Any?> ->
            check(!Estado.rodando) { "Encerre o mapeamento antes de revisar." }
            Registros.editar(context, id) { r ->
                (m["tipo"] as? String)?.takeIf { it in TIPOS }?.let {
                    // registro antigo: guarda o que a IA tinha dito antes de trocar
                    if (it != r.tipo && r.origem == "ia" && r.tipoIA == null) r.tipoIA = r.tipo
                    r.tipo = it
                }
                (m["obs"] as? String)?.let { r.obs = it }
                (m["junto"] as? String)?.let { r.junto = it }
                (m["orgao"] as? String)?.let { r.orgao = it }
                (m["pintura"] as? String)?.let { r.pintura = it }
                (m["naoE"] as? String)?.let { r.naoE = it }
                (m["incluir"] as? Boolean)?.let { r.incluir = it }
                (m["urgente"] as? Boolean)?.let { r.urgente = it }
                (m["escola"] as? Boolean)?.let { r.escola = it }
                (m["resolvido"] as? Number)?.let { r.resolvido = it.toLong() }
                (m["lat"] as? Number)?.let {
                    r.lat = it.toDouble()
                    r.rumo = null // ponto arrastado no mapa: a direção era a do lugar antigo
                }
                (m["lon"] as? Number)?.let { r.lon = it.toDouble() }
                if (listOf("rua", "numero", "bairro", "cep", "outroBairro").any { it in m }) {
                    val e = r.endereco ?: Endereco("", 0, "", "")
                    // a dúvida entre dois bairros só some quando a tela manda (outroBairro vazio)
                    val outro = m["outroBairro"] as? String ?: e.outroBairro
                    r.endereco = Endereco(
                        m["rua"] as? String ?: e.rua,
                        (m["numero"] as? Number)?.toInt() ?: e.numero,
                        m["bairro"] as? String ?: e.bairro,
                        m["cep"] as? String ?: e.cep,
                        outro,
                        if (outro.isEmpty()) "" else e.outroCep,
                        if (outro.isEmpty()) 0 else e.outroNumero,
                    ).takeIf { it.rua.isNotEmpty() || it.bairro.isNotEmpty() }
                }
            }
        }

        AsyncFunction("apagarRegistro") { id: String ->
            check(!Estado.rodando) { "Encerre o mapeamento antes de apagar." }
            Registros.apagar(context, id)
        }

        Function("pausar") { valor: Boolean ->
            if (Estado.rodando) {
                context.startService(
                    Intent(context, MapeamentoService::class.java).setAction(ACAO_PAUSAR).putExtra("valor", valor),
                )
            }
            Unit
        }

        Function("marcar") { tipo: String ->
            if (Estado.rodando) {
                context.startService(
                    Intent(context, MapeamentoService::class.java).setAction(ACAO_MARCAR).putExtra("tipo", tipo),
                )
            }
            Unit
        }

        AsyncFunction("borrarAreas") { id: String, areas: List<List<Double>> ->
            check(!Estado.rodando) { "Encerre o mapeamento antes de revisar." }
            val caixas = areas.map { (x, y, w, h) ->
                RectF(x.toFloat(), y.toFloat(), (x + w).toFloat(), (y + h).toFloat())
            }
            Registros.trocarFoto(context, id) { Rostos.pixelar(it, caixas) }
        }

        // fotos da galeria: devolve uma cópia sem rostos
        AsyncFunction("borrarRostos") { uri: String ->
            val foto = BitmapFactory.decodeFile(Uri.parse(uri).path) ?: error("Foto ilegível.")
            val destino = File(context.cacheDir, "rostos-${UUID.randomUUID()}.jpg")
            destino.outputStream().use { Rostos.borrar(context, foto).compress(Bitmap.CompressFormat.JPEG, 85, it) }
            Uri.fromFile(destino).toString()
        }

        AsyncFunction("percurso") { dia: String -> Percursos.doDia(context, dia) }

        AsyncFunction("enderecoEm") { lat: Double, lon: Double ->
            val base = enderecos ?: Enderecos(context).also { enderecos = it }
            base.buscar(lat, lon)?.let {
                // ponto arrastado no mapa: a pessoa escolheu o lugar, não há dúvida de lado
                mapOf("rua" to it.rua, "numero" to it.numero, "bairro" to it.bairro, "cep" to it.cep, "outroBairro" to "")
            }
        }

        AsyncFunction("leituras") { dia: String -> resumir(Leituras.doDia(context, dia))?.paraMapa() }

        AsyncFunction("exportar") { dia: String -> Uri.fromFile(exportarDia(context, dia)).toString() }

        View(VisorView::class) {}

        AsyncFunction("apagarRegistros") {
            check(!Estado.rodando) { "Encerre o mapeamento antes de apagar." }
            Registros.apagarTudo(context)
        }
    }

}

/** °C da bateria; nulo quando o aparelho não informa. */
fun temperaturaDaBateria(context: Context): Double? {
    val t = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        ?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
    return if (t == 0) null else t / 10.0
}
