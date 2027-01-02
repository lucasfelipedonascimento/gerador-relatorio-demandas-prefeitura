package br.ruaemdia.mapeamento

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.IdentityHashMap
import java.util.TreeMap
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * caixa em fração da imagem; nula quando o modelo só classifica a cena.
 * [outras] são os demais do mesmo tipo na mesma foto, como um segundo buraco. [tinta] só na faixa de pedestre;
 * [marca] é o desenho da medição da faixa ou do contorno do estrago, transparente e do formato da foto.
 * [notas]: a de cada caixa. [detalhe] vai para a observação do registro.
 */
data class Achado(
    val tipo: String, val conf: Float, val caixa: RectF?, val outras: List<RectF> = emptyList(), val tinta: Tinta? = null,
    val marca: Bitmap? = null, val notas: List<Float> = emptyList(), val detalhe: String = "",
    val daCena: Boolean = false,
) {
    /** A cena só olha uma foto em cada três: o que ela vê é contado à parte. */
    val chave get() = if (daCena) "cena:$tipo" else tipo
}

/** [olhados]: as chaves ([Achado.chave]) que esta foto poderia mostrar. [inteira]: a faixa de pedestre a levar até o outro lado da rua. [tempos]: ms de cada modelo. */
class Analise(val olhados: Set<String>, val inteira: FaixaAMedir?, val tempos: Map<String, Int>)

private const val LADO = 640
private const val LADO_CENA = 224
private const val MESMO = 0.6f // parte da caixa menor coberta pela outra para as duas serem o mesmo problema
private const val LIMIAR_CENA = 0.6
// detectores de várias classes: cortes escolhidos na validação do treino, na ordem das classes do modelo
private class Deteccao(val tipos: List<String>, val cortes: FloatArray, val soRua: Boolean)
private val VIAS = Deteccao(listOf("buraco", "rachadura"), floatArrayOf(0.53f, 0.5f), soRua = true)
// acha qualquer faixa de pedestre; quem diz se está apagada é o classificador, com a medição de tinta (Tinta.kt)
// placa fica em pé: caixa com esta parte de chão não é placa (os erros tinham 0,70 ou mais; as placas, 0,33 ou menos)
private const val PLACA_NO_CHAO = 0.5
// buraco e rachadura ficam no chão: risco no painel do carro não conta (os de verdade tinham 0,91 ou mais de chão)
private const val DANO_NO_CHAO = 0.5
private val FAIXA = Deteccao(listOf("faixa"), floatArrayOf(0.5f), soRua = true)
// listras medidas que bastam para dizer que a mancha de lixo é tinta de faixa, mesmo com nota baixa e sem o modelo de pintura ver
private val FAIXA_FRACA = Deteccao(listOf("faixa"), floatArrayOf(0.25f), soRua = true)
private const val LISTRAS_DE_FAIXA = 2
// segunda opinião da faixa: com nota menor que FAIXA_CERTA, o modelo de pintura também tem de ver faixa nesta parte da caixa
private const val FAIXA_CERTA = 0.7f
private const val FAIXA_PARTE = 0.1
// do carro, a faixa sai em pedaços, e os dos lados com nota baixa: valem se estão na mesma linha de um pedaço certo
private val FAIXA_LADOS = Deteccao(listOf("faixa"), floatArrayOf(0.2f), soRua = true)
private const val LINHA_TORTA = 0.35f // esta e as duas seguintes, em alturas da faixa
private const val ALTURA_PARECIDA = 0.6f
private const val VAO_ENTRE_LADOS = 3
// do carro, com a foto em pé, o detector de faixa olha só esta parte do quadrado, a partir de um pouco acima de onde a rua
// começa: vê de mais longe. Com a foto deitada, que já chega esticada a ele, a tira acha menos
private const val TIRA = 0.5f
private const val ACIMA_DA_RUA = 0.06f
private const val LADO_PINTURA = 512 // linhas, ciclofaixa, lombada, piso e a segunda opinião da faixa (Pintura.kt)
private val TODA_FOTO = setOf("buraco", "rachadura", "faixa", "linha", "ciclofaixa", "lombada", "entulho", "lixo", "poda", "mato")
// a mancha de lixo ou entulho com chance de não ser nada a partir de NADA sai
private const val CONFERIDAS = 3
private const val FOLGA_MANCHA = 1.15
private const val NADA = 0.5
private const val NA_DUVIDA = 0.1 // lixo ou entulho: com o contorno a menos disso do meio, a vista de perto ajuda a decidir
// o alagamento só a cena vê, e chão tremido ou com sombra a engana: com esta parte de piso seco na foto, não é
private const val PISO_SECO = 0.9
private const val QUASE = 0.64f
private const val LIMIAR_TRAVA = 0.4f // pessoa, bicicleta e moto: o que está dentro delas não é pichação
// placa em duas etapas (experimental): um modelo acha a placa, outro diz se o recorte está danificado
private const val LIMIAR_PLACA = 0.5f
private const val LIMIAR_DANO = 0.8f
private const val LADO_RECORTE = 224
private const val MARGEM_RECORTE = 0.15f
private const val LADO_MARCA = 960f // maior lado da imagem com a medição de tinta ou o contorno do estrago
private val ZERO = floatArrayOf(0f, 0f, 0f)
private val UM = floatArrayOf(1f, 1f, 1f)
private val MEDIA = floatArrayOf(0.48145466f, 0.4578275f, 0.40821073f)
private val DESVIO = floatArrayOf(0.26862954f, 0.26130258f, 0.27577711f)

/** Mesmos modelos e mesmas regras do PWA (public/js/ia-worker.js). Usar sempre da mesma thread. */
class Ia(context: Context) : AutoCloseable {
    private val ambiente = OrtEnvironment.getEnvironment().apply { setTelemetry(false) }
    private val opcoes = OrtSession.SessionOptions().apply {
        // metade dos núcleos: o outro app (navegação) também precisa do processador
        setIntraOpNumThreads(min(4, max(1, Runtime.getRuntime().availableProcessors() / 2)))
    }
    private val nomes = IdentityHashMap<OrtSession, String>()
    private val tempos = TreeMap<String, Long>() // nanossegundos de cada modelo na leitura atual
    private val vias = abrir(context, "vias.onnx")
    private val areaDano = abrir(context, "dano-area.onnx")
    private val pichacao = abrir(context, "pichacao.onnx")
    private val cena = abrir(context, "cena.onnx")
    private val faixa = abrir(context, "faixa.onnx")
    private val areaFaixa = abrir(context, "faixa-area.onnx")
    private val estadoFaixa = abrir(context, "faixa-estado.onnx")
    private val placa = abrir(context, "placa.onnx")
    private val estadoPlaca = abrir(context, "placa-estado.onnx")
    private val descarte = abrir(context, "descarte.onnx")
    private val veiculo by lazy { abrir(context, "veiculo.onnx").also { veiculoAberto = it } } // só quando parece haver pichação
    private var veiculoAberto: OrtSession? = null
    private val pintura = abrir(context, "pintura.onnx")
    private var vez = 0 // de quem é a vez no revezamento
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
    private val classesDaCena: List<String>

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
        classesDaCena = List(nomes.length()) { nomes.getString(it) }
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

    /** Chance de ser [classe] (nada, lixo, entulho ou galhos), pela cabeça treinada. */
    private fun chanceNaCena(e: FloatArray, norma: Double, classe: String): Double {
        val s = DoubleArray(pesosEntulho.size) { c ->
            var soma = 0.0
            for (i in e.indices) soma += pesosEntulho[c][i] * e[i]
            viesEntulho[c] + escalaEntulho * soma / norma
        }
        val topo = s.max()
        val p = DoubleArray(s.size) { exp(s[it] - topo) }
        return p[classesDaCena.indexOf(classe)] / p.sum()
    }

    private fun abrir(context: Context, nome: String) =
        ambiente.createSession(context.assets.open(nome).use { it.readBytes() }, opcoes).also { nomes[it] = nome.removeSuffix(".onnx") }

    /** Roda um modelo e soma o tempo dele na leitura atual. */
    private fun OrtSession.correr(entradas: Map<String, OnnxTensor>): OrtSession.Result {
        val inicio = System.nanoTime()
        return run(entradas).also { tempos.merge(nomes[this] ?: "outro", System.nanoTime() - inicio, Long::plus) }
    }

    /**
     * Roda os modelos um a um e entrega o que cada um achou assim que ele responde, sem esperar os demais.
     * O que está no chão e passa depressa (buraco, rachadura, faixa, linhas, lombada, entulho, lixo, galhos e mato) é
     * procurado em toda foto. O resto se reveza, um por foto, ou dois com o celular parado.
     */
    fun analisar(imagem: Bitmap, parado: Boolean, andando: Boolean, achou: (List<Achado>) -> Unit): Analise {
        fun entregar(achados: List<Achado>) {
            if (achados.isNotEmpty()) achou(achados)
        }
        tempos.clear()
        val chao = quadrado(imagem, imagem.height - min(imagem.height, imagem.width))
        val p = rodar(pintura, chao, "pintura")
        val doAsfalto = detectar(vias, imagem, VIAS).mapNotNull { soNoChao(imagem, it, p) }
        entregar(listOfNotNull(doAsfalto.find { it.tipo == "buraco" }?.let { contornar(imagem, it) }))
        val (apagada, inteira) = if (parado || podeTerFaixa(p)) acharFaixas(imagem, p, andando) else null to null
        entregar(listOfNotNull(apagada))
        entregar(acharPinturas(imagem, p))
        entregar(listOfNotNull(doAsfalto.find { it.tipo == "rachadura" }?.takeUnless { ehParalelepipedo(imagem) }?.let { contornar(imagem, it) }))
        val d = rodar(descarte, chao, "descarte")
        val cores = IntArray(chao.width * chao.height).also { chao.getPixels(it, 0, chao.width, 0, 0, chao.width, chao.height) }
        val manchas = lerDescarte(d, p, verdeDe(cores))
        val vistos = emAchados(imagem, conferir(imagem, manchas, d))
        entregar(vistos)
        val olhados = TODA_FOTO.toMutableSet()
        repeat(if (parado) 2 else 1) {
            when (vez++ % 3) {
                0 -> {
                    olhados += (classes + "entulho" + novos.map { it.tipo }).map { "cena:$it" }
                    entregar(olharCena(imagem, p, d, manchas, vistos))
                }
                1 -> {
                    olhados += "pichacao"
                    entregar(listOfNotNull(acharPichacao(imagem, chao)))
                }
                else -> {
                    olhados += "placa"
                    entregar(listOfNotNull(acharPlacaDanificada(imagem, p)))
                }
            }
        }
        return Analise(olhados, inteira, tempos.mapValues { (it.value / 1e6).roundToInt() })
    }

    /** Só a faixa de pedestre, num quadro que a câmera viu enquanto a IA olhava outro: no carro ela fica à vista por pouco mais de um segundo. */
    fun olharFaixa(imagem: Bitmap): Pair<Achado?, FaixaAMedir?> {
        val p = rodar(pintura, quadrado(imagem, imagem.height - min(imagem.height, imagem.width)), "pintura")
        return if (podeTerFaixa(p)) acharFaixas(imagem, p, true) else null to null
    }

    /** Um quadrado da foto (em pé) ou ela inteira (deitada), no tamanho que os modelos de pintura, descarte e pichação leem. */
    private fun quadrado(img: Bitmap, topo: Int): Bitmap {
        val tela = Bitmap.createBitmap(LADO_PINTURA, LADO_PINTURA, Bitmap.Config.ARGB_8888)
        // foto deitada: passa antes pela metade, porque reduzir demais de uma vez pula pontos e a linha fina some
        val larga = img.width > 2 * LADO_PINTURA
        val foto = if (larga) Bitmap.createScaledBitmap(img, img.width / 2, img.height, true) else img
        Canvas(tela).drawBitmap(foto, Rect(0, topo, foto.width, topo + min(img.height, img.width)), Rect(0, 0, LADO_PINTURA, LADO_PINTURA), suave)
        return tela
    }

    private fun rodar(modelo: OrtSession, tela: Bitmap, saida: String): FloatArray = tensor(tela, ZERO, UM).use { entrada ->
        modelo.correr(mapOf("images" to entrada)).use { r ->
            (r.get(saida).get() as OnnxTensor).numeros()
        }
    }

    /** A saída inteira, copiada de uma vez: número por número, os mapas grandes demoravam. */
    private fun OnnxTensor.numeros(): FloatArray {
        val b = byteBuffer.order(ByteOrder.nativeOrder()).asFloatBuffer()
        return FloatArray(b.remaining()).also { b.get(it) }
    }

    /** O vetor da imagem no cena.onnx e o tamanho dele. */
    private fun vetorDaCena(recorte: Bitmap): Pair<FloatArray, Double> = tensor(recorte, MEDIA, DESVIO).use { entrada ->
        cena.correr(mapOf("pixel_values" to entrada)).use { r ->
            val e = (r.get("image_embeds").get() as OnnxTensor).numeros()
            e to sqrt(e.sumOf { (it * it).toDouble() })
        }
    }

    /** Tira as manchas de lixo e entulho que são a tinta de uma faixa de pedestre. Só roda quando há mancha dessas. */
    private fun semFaixa(img: Bitmap, todas: List<Mancha>): List<Mancha> {
        var sujas = todas
        val achado = (if (sujas.isEmpty()) null else detectar(faixa, img, FAIXA_FRACA).firstOrNull()) ?: return sujas
        val k = min(img.height, img.width) / img.height.toFloat()
        for (q in listOfNotNull(achado.caixa) + achado.outras) {
            val topo = (q.top - 1 + k) / k
            val base = topo + q.height() / k
            val fora = sujas.filter { m ->
                m.l.count { (it % G + 0.5f) / G in q.left..q.right && (it / G + 0.5f) / G in topo..base } < m.l.size / 2.0
            }
            if (fora.size == sujas.size || !daParaMedir(q.width() * img.width, q.height() * img.height)) continue
            val rgb = reduzido(img, comFolga(img, q))
            if ((medirTinta(rgb, segmentar(areaFaixa, rgb))?.listras ?: 0) >= LISTRAS_DE_FAIXA) sujas = fora
        }
        return sujas
    }

    /**
     * Segunda conferência de lixo e entulho: olha de perto as maiores manchas e tira as que não parecem nada. Com [d], a saída
     * do descarte.onnx, decide também qual dos dois é; sem ela o contorno é fraco, e fica o tipo que a cena deu.
     */
    private fun conferir(img: Bitmap, manchas: List<Mancha>, d: FloatArray? = null): List<Mancha> {
        val alto = min(img.height, img.width)
        val topo = img.height - alto
        return manchas.filter { !it.suja } + semFaixa(img, manchas.filter { it.suja }).take(CONFERIDAS).mapNotNull { m ->
            val (x, y, l, a) = m.caixa
            val lado = max(l * img.width, a * alto) * FOLGA_MANCHA
            val cx = (x + l / 2) * img.width
            val cy = topo + (y + a / 2) * alto
            val r = Rect(
                max(0, floor(cx - lado / 2).toInt()), max(topo, floor(cy - lado / 2).toInt()),
                min(img.width, ceil(cx + lado / 2).toInt()), min(img.height, ceil(cy + lado / 2).toInt()),
            )
            val recorte = Bitmap.createScaledBitmap(Bitmap.createBitmap(img, r.left, r.top, r.width(), r.height()), LADO_CENA, LADO_CENA, true)
            val (e, norma) = vetorDaCena(recorte)
            if (chanceNaCena(e, norma, "nada") >= NADA) return@mapNotNull null
            if (d == null) return@mapNotNull m
            val entulho = chanceNaCena(e, norma, "entulho")
            var parte = parteEntulho(m.l, d)
            if (abs(parte - 0.5) < NA_DUVIDA) parte = (parte + entulho / (entulho + chanceNaCena(e, norma, "lixo"))) / 2
            Mancha(if (parte >= 0.5) "entulho" else "lixo", m.conf, m.l)
        }
    }

    /** Uma caixa [x, y, largura, altura] do quadrado de baixo, na foto. */
    private fun naFoto(c: DoubleArray, k: Float): RectF {
        val y = 1 - k + c[1].toFloat() * k
        return RectF(c[0].toFloat(), y, (c[0] + c[2]).toFloat(), y + c[3].toFloat() * k)
    }

    /** Manchas em achados, com o contorno de cada tipo. */
    private fun emAchados(img: Bitmap, manchas: List<Mancha>): List<Achado> {
        val alto = min(img.height, img.width)
        return juntarManchas(manchas).map { o ->
            val caixas = o.caixas.map { naFoto(it, alto / img.height.toFloat()) }
            Achado(o.tipo, o.conf, caixas[0], caixas.drop(1), marca = desenharMarca(img, listOf(Parte(Rect(0, img.height - alto, img.width, img.height), o.mapa!!, G))))
        }
    }

    /**
     * A cena inteira acusa lixo ou entulho até em areia de obra: só vale o que o modelo de contorno também enxerga, mesmo
     * fraco. [d], [manchas] e [vistos]: o que ele já respondeu, leu e entregou nesta foto.
     */
    private fun olharCena(img: Bitmap, p: FloatArray, d: FloatArray, manchas: List<Mancha>, vistos: List<Achado>): List<Achado> {
        fun sujo(a: Achado) = a.tipo == "lixo" || a.tipo == "entulho"
        val seco = parteChao(p, 0f, 0f, 1f, 1f) >= PISO_SECO
        val achados = classificarCena(img).filter { it.tipo != "alagamento" || !seco }.map { if (it.tipo == "alagamento") it.copy(conf = min(QUASE, it.conf)) else it }
        val suspeito = achados.find(::sujo)?.takeIf { manchas.none { it.suja } }
        val fracas = suspeito?.let { emAchados(img, conferir(img, confirmarCena(d, p, it.tipo, it.conf))) }.orEmpty()
        return (fracas + achados.filter { a -> !sujo(a) && vistos.none { it.tipo == a.tipo } }).map { it.copy(daCena = true) }
    }

    /** Pichação e grafite, com contorno. O desenho da placa, a bicicleta e a tatuagem ficam de fora. */
    private fun acharPichacao(img: Bitmap, chao: Bitmap): Achado? {
        val k = min(1.0, img.width / img.height.toDouble())
        val baixo = rodar(pichacao, chao, "pichacao")
        val q = if (k < 1) juntarQuadrados(rodar(pichacao, quadrado(img, 0), "pichacao"), baixo, k) else baixo
        if (!talvezPichacao(q, k)) return null
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, null, Rect(0, 0, LADO, LADO), suave)
        val proibidas = tensor(tela, ZERO, UM).use { entrada ->
            fun caixasDe(modelo: OrtSession, saida: String, minima: Float) = modelo.correr(mapOf("images" to entrada)).use { r ->
                val notas = (r.get(saida).get() as OnnxTensor).floatBuffer
                val caixas = (r.get("caixas").get() as OnnxTensor).floatBuffer
                val n = caixas.remaining() / 4
                val porCaixa = notas.remaining() / n
                (0 until n).filter { i -> (0 until porCaixa).any { notas.get(i * porCaixa + it) >= minima } }.map { i ->
                    val (cx, cy, w, h) = List(4) { caixas.get(i * 4 + it).toDouble() }
                    doubleArrayOf(cx - w / 2, cy - h / 2, w, h)
                }
            }
            caixasDe(veiculo, "outros", LIMIAR_TRAVA) + caixasDe(placa, "notas", LIMIAR_PLACA)
        }
        return lerPichacao(q, proibidas, k)?.let { o ->
            val caixas = o.caixas.map { naFoto(it, 1f) }
            Achado(o.tipo, o.conf, caixas[0], caixas.drop(1), marca = desenharMarca(img, listOf(Parte(Rect(0, 0, img.width, img.height), o.mapa!!, G))))
        }
    }

    /** Linha gasta, ciclofaixa apagada e lombada. */
    private fun acharPinturas(img: Bitmap, p: FloatArray): List<Achado> {
        val k = min(img.height, img.width) / img.height.toFloat()
        return lerPinturas(p).map { o ->
            val caixas = o.caixas.map { naFoto(it, k) }
            val marca = o.mapa?.let { desenharMarca(img, listOf(Parte(Rect(0, img.height - min(img.height, img.width), img.width, img.height), it, G))) }
            Achado(o.tipo, o.conf, caixas[0], caixas.drop(1), marca = marca, detalhe = o.detalhe)
        }
    }

    /** Olha de perto o chão (três quadrados pequenos na base). No paralelepípedo, a junta parece rachadura. */
    private fun ehParalelepipedo(img: Bitmap): Boolean {
        val m = (min(img.width, img.height) * fracaoPedra).toInt()
        var soma = 0.0
        for (x in listOf(0, (img.width - m) / 2, img.width - m)) {
            val recorte = Bitmap.createScaledBitmap(Bitmap.createBitmap(img, x, img.height - m, m, m), LADO_CENA, LADO_CENA, true)
            val (e, norma) = vetorDaCena(recorte)
            soma += probabilidades(e, norma, pedra.frases + naoPedra).take(pedra.frases.size).sum()
        }
        return soma / 3 >= pedra.corte
    }

    private fun tensor(quadrado: Bitmap, media: FloatArray, desvio: FloatArray): OnnxTensor {
        val lado = quadrado.width
        val n = lado * lado
        val px = IntArray(n)
        quadrado.getPixels(px, 0, lado, 0, 0, lado, lado)
        val (r, g, b) = List(3) { c -> FloatArray(256) { (it / 255f - media[c]) / desvio[c] } }
        val v = FloatArray(3 * n)
        for (i in 0 until n) {
            val c = px[i]
            v[i] = r[c shr 16 and 255]
            v[n + i] = g[c shr 8 and 255]
            v[2 * n + i] = b[c and 255]
        }
        // memória direta: o ONNX usa esta mesma, e a cópia é feita de uma vez, não número por número
        val direta = ByteBuffer.allocateDirect(12 * n).order(ByteOrder.nativeOrder()).asFloatBuffer().put(v)
        direta.rewind()
        return OnnxTensor.createTensor(ambiente, direta, longArrayOf(1, 3, lado.toLong(), lado.toLong()))
    }

    /**
     * Tudo o que passa do corte, um achado por classe: a caixa mais forte e as outras do mesmo tipo.
     * A imagem é esticada para 640 px, como no treino.
     * Com `soRua`, em foto em pé olha só o quadrado de baixo.
     */
    private fun detectar(sessao: OrtSession, img: Bitmap, d: Deteccao, tira: IntArray? = null): List<Achado> {
        val alto = tira?.get(1) ?: if (d.soRua) min(img.height, img.width) else img.height
        val topo = tira?.get(0) ?: (img.height - alto)
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, Rect(0, topo, img.width, topo + alto), Rect(0, 0, LADO, LADO), suave)
        tensor(tela, ZERO, UM).use { entrada ->
            sessao.correr(mapOf("images" to entrada)).use { r ->
                val notas = (r.get("notas").get() as OnnxTensor).floatBuffer // [1, n, classes]
                val caixas = (r.get("caixas").get() as OnnxTensor).floatBuffer
                val classes = d.tipos.size
                return d.tipos.indices.mapNotNull { c ->
                    val fortes = (0 until notas.remaining() / classes).filter { notas.get(it * classes + c) >= d.cortes[c] }
                        .sortedByDescending { notas.get(it * classes + c) }
                    if (fortes.isEmpty()) return@mapNotNull null
                    val vistas = ArrayList<RectF>()
                    val dasVistas = ArrayList<Float>()
                    for (m in fortes) {
                        val cw = caixas.get(m * 4 + 2)
                        val ch = caixas.get(m * 4 + 3)
                        val x = max(0f, caixas.get(m * 4) - cw / 2)
                        val y = max(0f, caixas.get(m * 4 + 1) - ch / 2)
                        val acima = (topo + y * alto) / img.height
                        val q = RectF(x, acima, x + min(1 - x, cw), acima + min(1 - y, ch) * alto / img.height)
                        if (vistas.none { cobertura(q, it) >= MESMO }) {
                            vistas.add(q)
                            dasVistas.add(notas.get(m * classes + c))
                        }
                    }
                    Achado(d.tipos[c], notas.get(fortes[0] * classes + c), vistas[0], vistas.drop(1), notas = dasVistas)
                }
            }
        }
    }

    /** Um mapa [lado] x [lado] e o lugar dele na foto. */
    class Parte(val recorte: Rect, val mapa: IntArray, val lado: Int = N)

    /** O buraco ou a rachadura só com as caixas que estão no chão. */
    private fun soNoChao(img: Bitmap, achado: Achado, p: FloatArray): Achado? {
        val k = min(img.height, img.width) / img.height.toFloat()
        val boas = (listOfNotNull(achado.caixa) + achado.outras).zip(achado.notas)
            .filter { (q) -> parteChao(p, q.left, (q.top - 1 + k) / k, q.width(), q.height() / k) >= DANO_NO_CHAO }
        if (boas.isEmpty()) return null
        return achado.copy(conf = boas[0].second, caixa = boas[0].first, outras = boas.drop(1).map { it.first }, notas = boas.map { it.second })
    }

    /** Põe no buraco ou na rachadura o desenho do contorno de cada caixa. Longe demais, fica só a caixa. */
    private fun contornar(img: Bitmap, achado: Achado): Achado {
        val partes = (listOfNotNull(achado.caixa) + achado.outras)
            .filter { daParaContornar(it.width() * img.width, it.height() * img.height) }
            .mapNotNull { q ->
                val recorte = comFolga(img, q)
                mapearDano(segmentar(areaDano, reduzido(img, recorte)), VIAS.tipos.indexOf(achado.tipo))?.let { Parte(recorte, it) }
            }
        return if (partes.isEmpty()) achado else achado.copy(marca = desenharMarca(img, partes))
    }

    private class FaixaMedida(val caixa: RectF, val recorte: Rect, val tinta: Tinta, val conf: Float) {
        fun comNota(nota: Float) = FaixaMedida(caixa, recorte, tinta.comNota(nota), conf)
    }

    /**
     * Faixas de pedestre (experimental): as que precisam de pintura, a mais gasta primeiro, e o que é preciso para levar
     * a faixa até o outro lado da rua, com a medição certa das listras que faltam.
     */
    private fun acharFaixas(img: Bitmap, p: FloatArray, andando: Boolean): Pair<Achado?, FaixaAMedir?> {
        val achado = detectar(faixa, img, FAIXA_LADOS, if (andando && img.height > img.width) tiraDaRua(img, p) else null).firstOrNull() ?: return null to null
        val k = min(img.height, img.width) / img.height.toFloat()
        val medidas = ArrayList<FaixaMedida>()
        val lados = ArrayList<RectF>()
        fun medir(q: RectF, conf: Float): FaixaMedida? {
            val recorte = comFolga(img, q)
            val rgb = reduzido(img, recorte)
            return medirTinta(rgb, segmentar(areaFaixa, rgb))?.let { FaixaMedida(q, recorte, it, conf) }
        }
        for ((q, nota) in (listOfNotNull(achado.caixa) + achado.outras).zip(achado.notas)) { // da maior nota para a menor
            if (nota < FAIXA.cortes[0]) {
                lados += q
                continue
            }
            if (nota < FAIXA_CERTA && parteFaixa(p, q.left, (q.top - 1 + k) / k, q.width(), q.height() / k) < FAIXA_PARTE) continue // seta, zebrado
            if (!daParaMedir(q.width() * img.width, q.height() * img.height, andando)) continue // longe demais
            val m = medir(q, nota) ?: continue
            medidas += m.comNota(chanceDeDano(estadoFaixa, img, q))
        }
        for (m in medidas.toList()) { // os pedaços da mesma faixa são medidos de novo juntos, se assim aparecem mais listras
            if (m !in medidas) continue
            val iguais = medidas.filter { it !== m && mesmaFaixa(m.caixa, it.caixa, img) }
            val demais = iguais.map { it.caixa } + lados.filter { mesmaFaixa(m.caixa, it, img) }
            if (demais.isEmpty()) continue
            val junta = medir(demais.fold(RectF(m.caixa)) { a, b -> a.apply { union(b) } }, m.conf) ?: continue
            if (junta.tinta.listras <= (iguais + m).maxOf { it.tinta.listras }) continue
            medidas[medidas.indexOf(m)] = junta.comNota((iguais + m).maxOf { it.tinta.gasta })
            medidas -= iguais.toSet()
        }
        if (medidas.isEmpty()) return null to null
        val gastas = medidas.filter { it.tinta.precisaPintar }.sortedByDescending { it.tinta.gasta }
        val principal = gastas.firstOrNull() ?: medidas.maxBy { it.caixa.width() * it.caixa.height() }
        val outras = gastas.drop(1)
        val inteira = FaixaAMedir.de(img, p, principal.tinta, principal.recorte, principal.conf, outras.map { Parte(it.recorte, it.tinta.mapa) })
        if (gastas.isEmpty()) return null to inteira
        val marca = desenharMarca(img, gastas.map { Parte(it.recorte, it.tinta.mapa) })
        return Achado("faixa", principal.conf, principal.caixa, outras.map { it.caixa }, principal.tinta, marca) to inteira
    }

    /** Topo e altura, em pontos da foto, da tira da rua que o detector de faixa olha com o carro andando. */
    private fun tiraDaRua(img: Bitmap, p: FloatArray): IntArray {
        val lado = min(img.height, img.width)
        val alto = (lado * TIRA).roundToInt()
        val topo = img.height - lado + ((comecoDaRua(p) - ACIMA_DA_RUA) * lado).roundToInt()
        return intArrayOf(topo.coerceIn(0, img.height - alto), alto)
    }

    /** Dois pedaços lado a lado da mesma faixa: na mesma linha da foto, com altura parecida e perto um do outro. */
    private fun mesmaFaixa(a: RectF, b: RectF, img: Bitmap): Boolean {
        val alta = max(a.height(), b.height())
        val vao = (max(a.left, b.left) - min(a.right, b.right)) * img.width
        return abs(a.centerY() - b.centerY()) <= LINHA_TORTA * alta && min(a.height(), b.height()) >= ALTURA_PARECIDA * alta &&
            vao <= VAO_ENTRE_LADOS * alta * img.height
    }

    /** Recorte da caixa com folga, em pixels da foto. */
    private fun comFolga(img: Bitmap, q: RectF): Rect {
        val mx = q.width() * FOLGA_FAIXA
        val my = q.height() * FOLGA_FAIXA
        return Rect(
            (max(q.left - mx, 0f) * img.width).toInt(), (max(q.top - my, 0f) * img.height).toInt(),
            min(ceil((q.right + mx) * img.width).toInt(), img.width), min(ceil((q.bottom + my) * img.height).toInt(), img.height),
        )
    }

    private fun reduzido(img: Bitmap, r: Rect): FloatArray {
        val px = IntArray(r.width() * r.height())
        img.getPixels(px, 0, r.width(), r.left, r.top, r.width(), r.height())
        return reduzir(px, r.width(), r.height())
    }

    /** Roda um segmentador no recorte reduzido: a nota de cada ponto, maior que zero onde está o que ele procura. */
    private fun segmentar(sessao: OrtSession, rgb: FloatArray): FloatArray {
        val lado = N.toLong()
        return OnnxTensor.createTensor(ambiente, FloatBuffer.wrap(rgb), longArrayOf(1, 3, lado, lado)).use { entrada ->
            sessao.correr(mapOf("images" to entrada)).use { r ->
                (r.get("area").get() as OnnxTensor).numeros()
            }
        }
    }

    /** Os mapas (medição da faixa ou contorno do estrago) numa imagem transparente do formato da foto, para a revisão mostrar por cima dela. */
    private fun desenharMarca(img: Bitmap, partes: List<Parte>): Bitmap {
        val escala = min(1f, LADO_MARCA / max(img.width, img.height))
        val marca = Bitmap.createBitmap((img.width * escala).roundToInt(), (img.height * escala).roundToInt(), Bitmap.Config.ARGB_8888)
        val tela = Canvas(marca)
        for (p in partes) {
            val r = p.recorte
            tela.drawBitmap(
                Bitmap.createBitmap(pintar(p.mapa), p.lado, p.lado, Bitmap.Config.ARGB_8888), null,
                RectF(r.left * escala, r.top * escala, r.right * escala, r.bottom * escala), suave,
            )
        }
        return marca
    }

    /** Quanto da caixa menor está dentro da outra: pega também a parte marcada de novo dentro do todo. */
    private fun cobertura(a: RectF, b: RectF): Float {
        val i = max(0f, min(a.right, b.right) - max(a.left, b.left)) * max(0f, min(a.bottom, b.bottom) - max(a.top, b.top))
        val m = min(a.width() * a.height(), b.width() * b.height())
        return if (m > 0) i / m else 1f
    }

    /** Sobreposição de duas caixas: área comum dividida pela área total. */
    private fun sobreposicao(a: RectF, b: RectF): Float {
        val i = max(0f, min(a.right, b.right) - max(a.left, b.left)) * max(0f, min(a.bottom, b.bottom) - max(a.top, b.top))
        val u = a.width() * a.height() + b.width() * b.height() - i
        return if (u > 0) i / u else 0f
    }

    /** Nota de um classificador de estado (placa danificada, faixa gasta) para o que está na caixa. */
    private fun chanceDeDano(sessao: OrtSession, img: Bitmap, q: RectF): Float {
        // recorte com 15% de folga, como no treino
        val mx = q.width() * MARGEM_RECORTE
        val my = q.height() * MARGEM_RECORTE
        val x1 = (max(q.left - mx, 0f) * img.width).toInt()
        val y1 = (max(q.top - my, 0f) * img.height).toInt()
        val x2 = min((min(q.right + mx, 1f) * img.width).toInt() + 1, img.width)
        val y2 = min((min(q.bottom + my, 1f) * img.height).toInt() + 1, img.height)
        if (x2 <= x1 || y2 <= y1) return 0f
        val recorte = Bitmap.createBitmap(LADO_RECORTE, LADO_RECORTE, Bitmap.Config.ARGB_8888)
        Canvas(recorte).drawBitmap(img, Rect(x1, y1, x2, y2), Rect(0, 0, LADO_RECORTE, LADO_RECORTE), suave)
        return tensor(recorte, ZERO, UM).use { entrada ->
            sessao.correr(mapOf("images" to entrada)).use { r -> (r.get("dano").get() as OnnxTensor).floatBuffer.get(0) }
        }
    }

    /** Placas de trânsito danificadas (experimental). Olha cada placa achada; a de maior chance de dano vem primeiro. */
    private fun acharPlacaDanificada(img: Bitmap, p: FloatArray): Achado? {
        val k = min(img.height, img.width) / img.height.toFloat()
        val tela = Bitmap.createBitmap(LADO, LADO, Bitmap.Config.ARGB_8888)
        Canvas(tela).drawBitmap(img, null, Rect(0, 0, LADO, LADO), suave)
        val candidatas = tensor(tela, ZERO, UM).use { entrada ->
            placa.correr(mapOf("images" to entrada)).use { r ->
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
        val danificadas = ArrayList<Pair<Float, RectF>>()
        for (q in candidatas) {
            if (vistas.any { sobreposicao(q, it) >= 0.5f }) continue // a mesma placa de novo
            vistas.add(q)
            if (parteChao(p, q.left, (q.top - 1 + k) / k, q.width(), q.height() / k) >= PLACA_NO_CHAO) continue // asfalto tremido ou sarjeta
            val conf = chanceDeDano(estadoPlaca, img, q)
            if (conf >= LIMIAR_DANO) danificadas.add(conf to q)
        }
        danificadas.sortByDescending { it.first }
        val (conf, q) = danificadas.firstOrNull() ?: return null
        return Achado("placa", conf, q, danificadas.drop(1).map { it.second })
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
            val (e, norma) = vetorDaCena(recorte)
            entulhado = max(entulhado, chanceNaCena(e, norma, "entulho"))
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
        pichacao.close()
        cena.close()
        faixa.close()
        placa.close()
        estadoPlaca.close()
        areaFaixa.close()
        estadoFaixa.close()
        descarte.close()
        veiculoAberto?.close()
        pintura.close()
        areaDano.close()
        opcoes.close()
    }
}
