package br.ruaemdia.mapeamento

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Matrix
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import android.util.Size
import android.view.OrientationEventListener
import android.view.Surface
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Um tipo de problema visto há pouco, para as molduras sobre a câmera. Sem caixas quando a IA só classifica a cena.
 * [marca]: o contorno colorido, do formato da foto, no lugar da moldura.
 */
class Destaque(val tipo: String, val caixas: List<RectF>, val proporcao: Double, val quando: Long, val marca: File? = null)

/** O que a tela e o botão flutuante mostram. Escrito pelo serviço. */
object Estado {
    @Volatile var rodando = false
    @Volatile var pausado = false
    @Volatile var appVisivel = false
    @Volatile var iaPronta = false
    @Volatile var falha: String? = null
    @Volatile var cameraAberta = false
    @Volatile var posicao: Location? = null
    @Volatile var endereco: Endereco? = null
    @Volatile var analises = 0
    @Volatile var analisesForaDaTela = 0
    @Volatile var msUltima = 0L
    @Volatile var encontradas = 0
    @Volatile var ultimaImagem: Bitmap? = null
    @Volatile var ultimaImagemEm = 0L

    /** Um por tipo; a lista é sempre trocada inteira, nunca alterada. */
    @Volatile var destaques: List<Destaque> = emptyList()

    fun gpsBom(): Boolean {
        val p = posicao ?: return false
        val idade = (SystemClock.elapsedRealtimeNanos() - p.elapsedRealtimeNanos) / 1_000_000
        return p.accuracy <= PRECISAO_MAX && idade < IDADE_MAX
    }

    fun situacao(): String = when {
        falha != null -> falha!!
        pausado -> "Pausado: câmera liberada"
        !cameraAberta -> "Câmera indisponível"
        !iaPronta -> "Preparando o reconhecimento…"
        posicao == null -> "Esperando o GPS"
        !gpsBom() -> "Sinal de GPS fraco"
        msUltima > 0 -> "Mapeando agora · leitura $msUltima ms"
        else -> "Mapeando agora"
    }

    private const val PRECISAO_MAX = 60f // m
    private const val IDADE_MAX = 60_000 // ms
}

private const val INTERVALO = 300L // ms entre imagens guardadas enquanto a IA trabalha; quando ela termina, pega a próxima da câmera
private const val GRAUS_A_CADA = 15_000L // ms entre as medidas de temperatura
private const val ENTRE_FAIXAS = 3000L // ms: folga entre as contas da faixa de um lado ao outro, quando a medição comum não viu desgaste
private const val PARADO = 2f // m/s: abaixo disso dá para olhar mais coisas em cada foto
private const val ANDANDO = 5f // m/s: a partir daqui a faixa de pedestre passa depressa demais para uma leitura só
private const val METROS_ENTRE_QUADROS = 8f // dos quadros que passaram durante a leitura, um a cada tantos metros é olhado, só para faixa
private const val QUADROS_GUARDADOS = 6
private const val PARTE_DA_LEITURA = 0.5 // esses quadros gastam até isso do tempo da última leitura: mais que isso atrasaria os outros problemas
private const val CONF_DIRETA = 0.65f // acima disso basta um quadro; abaixo, 2 dos últimos 3
private const val LISTRAS_CERTAS = 4 // de carro não há segunda foto: tantas listras medidas já confirmam a faixa, mesmo com menos certeza
private const val CONF_SUJEIRA = 0.8f // entulho e lixo: olhados em toda foto, dá tempo de ver duas vezes, e a foto tremida engana uma
private val SUJEIRA = setOf("entulho", "lixo")
private const val RAIO_REPETIDO = 20.0 // m
private const val FOLGA_CONTINUA = 5000L // ms sem ver até considerar que passou; em aparelho lento, três leituras
private const val RAIO_CONTINUO = 60.0 // m
const val DURACAO_DESTAQUE = 1600L // ms que a moldura fica na tela
private const val MESMA_CENA = 0.65 // semelhança entre a foto analisada e o que a câmera mostra agora; fotos diferentes ficam abaixo disso
private const val CANAL = "mapeamento"
private const val AVISO = 1
const val ACAO_ENCERRAR = "br.ruaemdia.app.ENCERRAR"
const val ACAO_MARCAR = "br.ruaemdia.app.MARCAR"
const val ACAO_PAUSAR = "br.ruaemdia.app.PAUSAR"
private const val PASSO_PERCURSO = 8.0 // m entre pontos do caminho
private const val TAG = "RuaEmDia"

/**
 * Serviço em primeiro plano: é o que mantém câmera, GPS e IA funcionando com outro app na frente.
 * Precisa ser iniciado com a tela do Rua em Dia aberta (regra do Android para câmera).
 */
class MapeamentoService : LifecycleService(), LocationListener {
    private val principal = Handler(Looper.getMainLooper())
    private val analise = Executors.newSingleThreadExecutor() // IA, uma análise por vez
    // leva a faixa de pedestre até o outro lado da rua: demora, e com prioridade baixa não atrasa a IA
    private val contas = Executors.newSingleThreadExecutor { Thread(it).apply { priority = Thread.MIN_PRIORITY } }
    private val contando = AtomicBoolean(false)
    @Volatile private var contouEm = 0L
    // borrão e gravação: com prioridade baixa não atrasam a análise
    private val gravacao = Executors.newSingleThreadExecutor { Thread(it).apply { priority = Thread.MIN_PRIORITY } }
    private val captura = Executors.newSingleThreadExecutor() // câmera: não espera a IA
    private val analisando = AtomicBoolean(false)
    private var ultimoOlhado = 0L // chegada do último quadro que foi, ou vai ser, olhado
    private var msPassado = 0.0 // quanto custa olhar um desses quadros
    private val passados = ArrayDeque<Passado>() // o que a câmera viu enquanto a IA olhava outra foto, com o carro andando
    private var flutuante: Flutuante? = null
    private var trava: PowerManager.WakeLock? = null
    private var orientacao: OrientationEventListener? = null
    private var provedor: ProcessCameraProvider? = null
    private var iniciado = false
    // cada retomada é um trecho novo: o mapa não liga com uma reta o que ficou sem gravar
    private var trecho = System.currentTimeMillis()

    // usados somente na thread de análise
    private var ia: Ia? = null
    private val historico = HashMap<String, List<Boolean>>() // tipo -> se foi visto nas 2 últimas fotos em que a IA procurou por ele
    private class Visto(val quando: Long, val registro: Registro)

    // usados nas threads de análise e de gravação
    private val enderecos by lazy { runCatching { Enderecos(this) }.onFailure { Log.e(TAG, "sem endereços", it) }.getOrNull() }
    private val vistos = ConcurrentHashMap<String, Visto>()
    private val pendentes = ConcurrentHashMap<String, Registro>() // detectados que ainda não foram gravados
    private var inicioImagem = 0L // thread da câmera
    private var inicioAnalise = 0L // thread da câmera

    private val relogio = object : Runnable {
        override fun run() {
            flutuante?.atualizar()
            principal.postDelayed(this, 1000)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        if (intent?.action == ACAO_ENCERRAR) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!iniciado) iniciar()
        if (intent?.action == ACAO_PAUSAR) pausar(intent.getBooleanExtra("valor", !Estado.pausado))
        if (intent?.action == ACAO_MARCAR) {
            val tipo = intent.getStringExtra("tipo")
            val quadro = quadroAtual()
            if (tipo != null && tipo in TIPOS && quadro != null) marcar(tipo, quadro)
        }
        return START_NOT_STICKY // o Android não deixa reabrir a câmera sem o usuário
    }

    private fun iniciar() {
        iniciado = true
        try {
            ServiceCompat.startForeground(
                this, AVISO, notificacao(),
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
            )
        } catch (e: Exception) {
            Log.e(TAG, "não foi possível iniciar em primeiro plano", e)
            stopSelf()
            return
        }
        Estado.apply {
            rodando = true; pausado = false; iaPronta = false; falha = null; cameraAberta = false
            posicao = null; endereco = null; analises = 0; analisesForaDaTela = 0; msUltima = 0
            ultimaImagem = null; destaques = emptyList()
        }
        trava = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ruaemdia:mapeamento")
            .apply { acquire(6 * 60 * 60 * 1000L) }

        analise.execute {
            try {
                Estado.encontradas = hoje().size
                enderecos // já deixa carregado
                Leituras.apagarAntigas(this)
                ia = Ia(this)
                Estado.iaPronta = true
            } catch (e: Throwable) {
                Log.e(TAG, "falha ao preparar", e)
                Estado.falha = "Sem reconhecimento: use Marcar"
            }
        }
        flutuante = Flutuante(this).also { it.mostrar() }
        principal.post(relogio)
        Gps.limpar()
        ligarGps()
        ligarCamera()
    }

    private fun hoje(): List<Registro> {
        val dia = diaDe(System.currentTimeMillis())
        return Registros.todos(this).filter { diaDe(it.t) == dia }
    }

    /**
     * Como num gravador de tela: pausar solta a câmera (para o usuário usá-la em outro app) e o GPS,
     * mas mantém o serviço, o botão, os registros e o caminho já feito. Só na thread principal.
     */
    fun pausar(valor: Boolean) {
        if (!Estado.rodando || Estado.pausado == valor) return
        Estado.pausado = valor
        if (valor) {
            orientacao?.disable()
            Visor.usar(null)
            provedor?.unbindAll()
            getSystemService(LocationManager::class.java).removeUpdates(this)
            Estado.cameraAberta = false
            Estado.posicao = null
            Estado.ultimaImagem = null
            Estado.destaques = emptyList()
            trava?.takeIf { it.isHeld }?.release()
        } else {
            trecho = System.currentTimeMillis()
            analise.execute { historico.clear() }
            trava?.acquire(6 * 60 * 60 * 1000L)
            Gps.limpar() // o caminho de antes da pausa pode ser em outro lugar
            ligarGps()
            ligarCamera()
        }
        getSystemService(NotificationManager::class.java).notify(AVISO, notificacao())
        flutuante?.atualizar()
    }

    // ---------- localização ----------
    private fun ligarGps() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return
        val gps = getSystemService(LocationManager::class.java)
        gps.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
    }

    override fun onLocationChanged(location: Location) {
        Estado.posicao = location
        Gps.guardar(location)
        analise.execute {
            val onde = Gps.onde(location.elapsedRealtimeNanos)
            Estado.endereco = onde?.let { enderecos?.buscar(it.lat, it.lon, it.precisao) }
            if (Estado.gpsBom() && !Estado.pausado) {
                Percursos.adicionar(this, trecho, location.latitude, location.longitude, PASSO_PERCURSO)
            }
        }
    }

    // o Android antigo chama estes e não tem implementação padrão
    @Deprecated("Deprecated in Java")
    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    override fun onProviderEnabled(provider: String) = Unit
    override fun onProviderDisabled(provider: String) = Unit

    // ---------- câmera ----------
    private fun ligarCamera() {
        val futuro = ProcessCameraProvider.getInstance(this)
        futuro.addListener({
            if (!Estado.rodando || Estado.pausado) return@addListener
            try {
                val resolucao = ResolutionSelector.Builder().setResolutionStrategy(
                    ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER),
                ).build()
                val uso = ImageAnalysis.Builder()
                    .setResolutionSelector(resolucao)
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
                    .build()
                uso.setAnalyzer(captura, ::aoReceber)
                val p = futuro.get().also { provedor = it }
                p.unbindAll()
                val previa = Preview.Builder().setResolutionSelector(resolucao).build()
                val camera = p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, uso, previa)
                Visor.usar(previa)
                camera.cameraInfo.cameraState.removeObservers(this)
                camera.cameraInfo.cameraState.observe(this) {
                    Estado.cameraAberta = !Estado.pausado && it.type == CameraState.Type.OPEN
                }
                acompanharOrientacao(uso)
            } catch (e: Exception) {
                Log.e(TAG, "falha na câmera", e)
                Estado.falha = "Não foi possível abrir a câmera"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    /** A foto sai em pé ou deitada conforme o celular está no suporte, e não conforme o app na tela. */
    private fun acompanharOrientacao(uso: ImageAnalysis) {
        orientacao?.disable()
        orientacao = object : OrientationEventListener(this) {
            override fun onOrientationChanged(graus: Int) {
                if (graus == ORIENTATION_UNKNOWN) return
                uso.targetRotation = when (graus) {
                    in 45..134 -> Surface.ROTATION_270
                    in 135..224 -> Surface.ROTATION_180
                    in 225..314 -> Surface.ROTATION_90
                    else -> Surface.ROTATION_0
                }
            }
        }.also { it.enable() }
    }

    /** Guarda a imagem mais recente e, se a IA estiver livre, manda analisar. */
    private fun aoReceber(imagem: ImageProxy) {
        val agora = SystemClock.elapsedRealtime()
        // a IA livre não espera a vez: no carro, cada 0,1 s parado é 1 m de rua sem olhar
        val livre = Estado.iaPronta && !analisando.get() && agora - inicioAnalise >= INTERVALO
        if (Estado.pausado || (!livre && agora - inicioImagem < INTERVALO)) {
            imagem.close()
            return
        }
        inicioImagem = agora
        try {
            val quadro = imagem.use { emPe(it) }
            Estado.ultimaImagem = quadro
            Estado.ultimaImagemEm = agora
            if (!Estado.iaPronta) return
            val pos = onde() // onde a foto foi tirada
            if (!analisando.compareAndSet(false, true)) return guardarPassado(quadro, pos, agora)
            inicioAnalise = agora
            ultimoOlhado = agora
            analise.execute { analisar(quadro, pos) }
        } catch (e: Exception) {
            analisando.set(false)
            Log.w(TAG, "falha na captura", e)
        }
    }

    private class Passado(val quadro: Bitmap, val pos: Onde?)

    private fun velocidade() = Estado.posicao?.takeIf { it.hasSpeed() }?.speed

    /** Guarda o quadro se o carro andou o bastante desde o último. Cheia a fila, sai o mais antigo. */
    private fun guardarPassado(quadro: Bitmap, pos: Onde?, agora: Long) = synchronized(passados) {
        val vel = velocidade() ?: return
        if (vel < ANDANDO || (agora - ultimoOlhado) / 1000f * vel < METROS_ENTRE_QUADROS) return
        ultimoOlhado = agora
        if (passados.size == QUADROS_GUARDADOS) passados.removeFirst()
        passados.addLast(Passado(quadro, pos))
    }

    /** Procura faixa de pedestre nos quadros que passaram durante a leitura. Os que chegarem agora ficam para a próxima vez. */
    private fun olharPassados(modelo: Ia) {
        val fila = synchronized(passados) { passados.toList().also { passados.clear() } }
        val leitura = Estado.msUltima.toDouble()
        val custo = if (msPassado > 0) msPassado else max(1.0, leitura / 3)
        val cabem = min(fila.size, max(1, (PARTE_DA_LEITURA * leitura / custo).toInt()))
        for (i in 0 until cabem) {
            if (!Estado.rodando || Estado.pausado) return
            val q = fila[((i + 0.5) * fila.size / cabem).toInt()] // espalhados pelo trecho
            val inicio = SystemClock.elapsedRealtime()
            val (achado, inteira) = modelo.olharFaixa(q.quadro)
            if (achado != null) {
                destacar(listOf(achado), q.quadro)
                aplicarRegras(listOf(achado), q.quadro, q.pos, inteira)
            } else if (inteira != null) conferirFaixa(inteira, q.quadro, q.pos)
            historico["faixa"] = (historico["faixa"].orEmpty() + (achado != null)).takeLast(2)
            val ms = (SystemClock.elapsedRealtime() - inicio).toDouble()
            msPassado = if (msPassado > 0) (msPassado + ms) / 2 else ms
        }
    }

    private fun analisar(quadro: Bitmap, pos: Onde?) {
        try {
            val modelo = ia ?: return
            val inicio = SystemClock.elapsedRealtime()
            val quando = System.currentTimeMillis()
            val vistosAgora = mutableSetOf<String>() // chaves
            val tipos = mutableSetOf<String>()
            val vel = velocidade()
            val daFaixa = ArrayList<Achado>() // espera a análise acabar: aí já se sabe o que levar até o outro lado da rua
            val r = modelo.analisar(quadro, vel != null && vel < PARADO, vel != null && vel >= ANDANDO) { achados ->
                destacar(achados, quadro)
                vistosAgora.addAll(achados.map { it.chave })
                tipos.addAll(achados.map { it.tipo })
                val (faixas, demais) = achados.partition { it.tipo == "faixa" }
                daFaixa += faixas
                aplicarRegras(demais, quadro, pos)
            }
            aplicarRegras(daFaixa, quadro, pos, r.inteira)
            if (daFaixa.isEmpty() && r.inteira != null) conferirFaixa(r.inteira, quadro, pos)
            for (c in r.olhados + vistosAgora) historico[c] = (historico[c].orEmpty() + (c in vistosAgora)).takeLast(2)
            Estado.msUltima = SystemClock.elapsedRealtime() - inicio
            Estado.analises++
            val leitura = Leitura(quando, Estado.msUltima.toInt(), vel?.toDouble(), bateria(), r.tempos, tipos.toList())
            gravacao.execute { runCatching { Leituras.guardar(this, leitura) }.onFailure { Log.w(TAG, "tempo da leitura não gravado", it) } }
            if (!Estado.appVisivel) Estado.analisesForaDaTela++
            olharPassados(modelo)
        } catch (e: Exception) {
            Log.w(TAG, "falha na análise", e)
        } finally {
            analisando.set(false)
        }
    }

    private var graus: Double? = null
    private var grausEm = -GRAUS_A_CADA

    /** °C da bateria, para saber se o calor deixa a leitura lenta. */
    private fun bateria(): Double? {
        val agora = SystemClock.elapsedRealtime()
        if (agora - grausEm >= GRAUS_A_CADA) {
            grausEm = agora
            graus = temperaturaDaBateria(this)
        }
        return graus
    }

    /** Mostra tudo o que foi visto: cada tipo troca só a sua moldura e some sozinho quando deixa de ser visto. */
    private fun destacar(achados: List<Achado>, quadro: Bitmap) {
        if (Estado.pausado) return
        val agora = SystemClock.elapsedRealtime()
        val coloridos = achados.any { it.tipo in CONTORNADOS && it.marca != null }
        // a rua já é outra: o contorno cairia em cima do que não é o problema, então fica só o nome
        val mesma = coloridos && Estado.ultimaImagem?.let { it === quadro || parecidas(quadro, it) } != false
        val novos = achados.map {
            val proporcao = quadro.width.toDouble() / quadro.height
            if (it.tipo in CONTORNADOS && it.marca != null && !mesma) Destaque(it.tipo, emptyList(), proporcao, agora)
            else Destaque(it.tipo, listOfNotNull(it.caixa) + it.outras, proporcao, agora, contornoAoVivo(it))
        }
        Estado.destaques = Estado.destaques.filter { d -> agora - d.quando < DURACAO_DESTAQUE && novos.none { it.tipo == d.tipo } } + novos
    }

    /** A imagem em 24 x 24 tons de cinza, com média zero, para comparar cenas. */
    private fun miniatura(img: Bitmap): DoubleArray {
        // em duas etapas: reduzir demais de uma vez pula pontos
        val px = IntArray(576)
        Bitmap.createScaledBitmap(Bitmap.createScaledBitmap(Bitmap.createScaledBitmap(img, 384, 384, true), 96, 96, true), 24, 24, true).getPixels(px, 0, 24, 0, 0, 24, 24)
        val v = DoubleArray(576) { 0.299 * (px[it] shr 16 and 255) + 0.587 * (px[it] shr 8 and 255) + 0.114 * (px[it] and 255) }
        val media = v.average()
        val norma = sqrt(v.sumOf { (it - media) * (it - media) }).takeIf { it > 0 } ?: 1.0
        return DoubleArray(576) { (v[it] - media) / norma }
    }

    private fun parecidas(a: Bitmap, b: Bitmap): Boolean {
        val y = miniatura(b)
        return miniatura(a).withIndex().sumOf { (i, v) -> v * y[i] } >= MESMA_CENA
    }

    /** O contorno num arquivo que a tela consegue abrir; os que já sumiram da tela são apagados. Sem o app à vista, nem grava. */
    private fun contornoAoVivo(a: Achado): File? {
        val marca = a.marca?.takeIf { a.tipo in CONTORNADOS && Estado.appVisivel } ?: return null
        val pasta = File(cacheDir, "contornos").apply { mkdirs() }
        val agora = System.currentTimeMillis()
        pasta.listFiles()?.filter { agora - it.lastModified() > 3 * DURACAO_DESTAQUE }?.forEach { it.delete() }
        return runCatching { File(pasta, "${a.tipo}-$agora.png").also { f -> f.outputStream().use { marca.compress(Bitmap.CompressFormat.PNG, 100, it) } } }
            .onFailure { Log.w(TAG, "contorno fora da tela", it) }.getOrNull()
    }

    private fun emPe(imagem: ImageProxy): Bitmap {
        val bruto = imagem.toBitmap()
        val giro = imagem.imageInfo.rotationDegrees
        val esc = min(1f, 1280f / max(bruto.width, bruto.height))
        if (giro == 0 && esc == 1f) return bruto
        val m = Matrix().apply { postScale(esc, esc); postRotate(giro.toFloat()) }
        return Bitmap.createBitmap(bruto, 0, 0, bruto.width, bruto.height, m, true)
    }

    // ---------- registro (mesmas regras do PWA) ----------
    /** A faixa parece boa, mas pode ter listras que sumiram do outro lado da rua: confere à parte. */
    private fun conferirFaixa(inteira: FaixaAMedir, quadro: Bitmap, pos: Onde?) {
        if (pos == null || SystemClock.elapsedRealtime() - contouEm < ENTRE_FAIXAS || !contando.compareAndSet(false, true)) return
        contas.execute {
            try {
                val a = inteira.completar()
                if (a != null && a.tinta!!.faltam >= SUMIDAS && Estado.rodando) analise.execute { aplicarRegras(listOf(a), quadro, pos, direto = true) }
            } catch (e: Exception) {
                Log.w(TAG, "falha ao completar a faixa", e)
            } finally {
                contouEm = SystemClock.elapsedRealtime()
                contando.set(false)
            }
        }
    }

    /** Manda salvar. A faixa passa antes pela conta que a leva até o outro lado da rua: o registro sai alguns segundos depois. */
    private fun mandarGravar(a: Achado, inteira: FaixaAMedir?, salvar: (Achado) -> Unit) {
        if (inteira == null) return gravacao.execute { salvar(a) }
        contas.execute {
            val m = runCatching { inteira.completar() }.onFailure { Log.w(TAG, "falha ao completar a faixa", it) }.getOrNull()
            gravacao.execute { salvar(if (m == null) a else a.copy(caixa = m.caixa, tinta = m.tinta, marca = m.marca)) }
        }
    }

    /** [inteira]: o que falta medir da faixa; [direto]: já foi conferida, não espera a segunda foto. */
    private fun aplicarRegras(achados: List<Achado>, quadro: Bitmap, pos: Onde?, inteira: FaixaAMedir? = null, direto: Boolean = false) {
        if (pos == null) return
        for (a in achados) {
            // faixa com desgaste no limite também espera a segunda foto: a sombra de uma só pode enganar a medição
            val certa = a.conf >= (if (a.chave in SUJEIRA) CONF_SUJEIRA else CONF_DIRETA) ||
                ((a.tinta?.listras ?: 0) >= LISTRAS_CERTAS && (velocidade() ?: 0f) >= ANDANDO)
            val basta = direto || (certa && a.tinta?.evidente != false)
            if (!basta && historico[a.chave].orEmpty().none { it }) continue
            val agora = System.currentTimeMillis()
            val visto = vistos[a.tipo]
            // visto sem interrupção enquanto o carro anda também é o mesmo problema
            val continuo = visto != null && agora - visto.quando < max(FOLGA_CONTINUA, 3 * Estado.msUltima) && perto(visto.registro, pos, RAIO_CONTINUO)
            val igual = if (continuo) visto!!.registro
            else (hoje() + pendentes.values).find { it.tipo == a.tipo && perto(it, pos, RAIO_REPETIDO) }
            if (igual != null) {
                vistos[a.tipo] = Visto(agora, igual)
                // mesma ocorrência vista melhor: troca só a foto
                if (igual.origem == "ia" && a.conf > igual.conf + 0.1f) {
                    igual.conf = a.conf
                    igual.tipoIA = a.tipo
                    igual.antigo = false
                    mandarGravar(a, inteira) { m ->
                        try {
                            medir(igual, m)
                            val limpa = Rostos.borrar(this, quadro)
                            Registros.salvar(this, igual, marcado(limpa, m), limpa.takeIf { temMoldura(m) }, m.marca)
                        } catch (e: Exception) {
                            Log.w(TAG, "falha ao trocar a foto", e)
                        }
                    }
                }
                continue
            }
            val novo = criar(a.tipo, a.conf, "ia", pos, a)
            vistos[a.tipo] = Visto(agora, novo)
            pendentes[novo.id] = novo
            mandarGravar(a, inteira) { m ->
                try {
                    medir(novo, m)
                    gravar(novo, quadro, m)
                    vibrar()
                } catch (e: Exception) {
                    Log.e(TAG, "falha ao salvar", e)
                    vistos.remove(a.tipo) // a próxima análise tenta de novo
                    avisarFalha()
                } finally {
                    pendentes.remove(novo.id)
                }
            }
        }
    }

    /** O contorno colorido fica num arquivo à parte: a foto não leva moldura. */
    private fun temMoldura(a: Achado?) = a?.caixa != null && !(a.tipo in CONTORNADOS && a.marca != null)

    /** Cópia da foto com a moldura de tudo o que a IA viu desse tipo. */
    private fun marcado(quadro: Bitmap, achado: Achado?): Bitmap {
        if (!temMoldura(achado)) return quadro
        val caixas = listOfNotNull(achado?.caixa) + achado?.outras.orEmpty()
        val copia = quadro.copy(Bitmap.Config.ARGB_8888, true)
        val traco = Paint().apply {
            style = Paint.Style.STROKE
            color = Cor.sol
            strokeWidth = max(2f, copia.width / 200f)
        }
        val tela = Canvas(copia)
        for (c in caixas) {
            tela.drawRect(c.left * copia.width, c.top * copia.height, c.right * copia.width, c.bottom * copia.height, traco)
        }
        return copia
    }

    private fun perto(r: Registro, pos: Onde, raio: Double): Boolean {
        val lat = r.lat ?: return false
        val lon = r.lon ?: return false
        return metros(lat, lon, pos.lat, pos.lon) < raio
    }

    /** A média das últimas leituras, quando o GPS está bom. */
    private fun onde(): Onde? = if (Estado.gpsBom()) Gps.onde(SystemClock.elapsedRealtimeNanos()) else null

    private fun lados(c: RectF) = listOf(c.left, c.top, c.width(), c.height())

    /** Põe no registro onde a IA viu o problema e a medição dela. */
    private fun medir(r: Registro, a: Achado) {
        r.caixa = a.caixa?.let(::lados)
        r.outras = a.outras.map(::lados)
        r.tinta = a.tinta?.numeros()
    }

    private fun criar(tipo: String, conf: Float, origem: String, pos: Onde?, achado: Achado? = null) = Registro(
        UUID.randomUUID().toString(), tipo, conf, System.currentTimeMillis(),
        pos?.lat, pos?.lon, pos?.let { enderecos?.buscar(it.lat, it.lon, it.precisao) }, origem,
        tipoIA = tipo.takeIf { origem == "ia" }, obs = achado?.detalhe.orEmpty(), rumo = pos?.rumo,
    ).apply {
        if (achado != null) medir(this, achado)
        // a IA não sabe se a pintura está apagada: fica fora do documento até a pessoa responder na revisão
        if (tipo == "lombada" && origem == "ia") {
            incluir = false
            pintura = "conferir"
        }
    }

    /** Grava a foto, já borrada aqui, e avisa na tela. Só na thread de gravação. */
    private fun gravar(r: Registro, foto: Bitmap, achado: Achado? = null) {
        val quadro = Rostos.borrar(this, foto)
        val pos = r.lat?.let { lat -> r.lon?.let { lon -> lat to lon } }
        Registros.salvar(this, r, marcado(quadro, achado), quadro.takeIf { temMoldura(achado) }, achado?.marca)
        Estado.encontradas = hoje().size
        val antigo = pos != null && Registros.todos(this).any {
            it.tipo == r.tipo && it.incluir && it.resolvido == 0L && diaDe(it.t) < diaDe(r.t) &&
                it.lat != null && it.lon != null && metros(it.lat!!, it.lon!!, pos.first, pos.second) < RAIO_REPETIDO
        }
        val aviso = if (antigo) "já mapeado antes" else "registrado"
        principal.post {
            if (r.pintura == "conferir") flutuante?.avisar("Lombada vista", "Confira a pintura na revisão")
            else flutuante?.avisar("${TIPOS[r.tipo]} $aviso", r.endereco?.bairro)
        }
    }

    private fun avisarFalha() {
        principal.post { flutuante?.avisar("Não foi possível salvar", "O celular pode estar sem espaço") }
    }

    private fun vibrar() {
        @Suppress("DEPRECATION")
        val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        v.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE))
    }

    // ---------- comandos do botão flutuante ----------
    fun marcar(tipo: String, quadro: Bitmap) {
        vibrar() // na hora do toque: quem está andando não precisa esperar olhando a tela
        val pos = onde()
        gravacao.execute {
            try {
                gravar(criar(tipo, 1f, "manual", pos), quadro)
            } catch (e: Exception) {
                Log.e(TAG, "falha ao salvar", e)
                avisarFalha()
            }
        }
    }

    /** O último quadro da câmera, se for recente. */
    fun quadroAtual(): Bitmap? =
        Estado.ultimaImagem?.takeIf { SystemClock.elapsedRealtime() - Estado.ultimaImagemEm < 3000 }

    private fun notificacao(): Notification {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CANAL, "Mapeamento", NotificationManager.IMPORTANCE_LOW))
        val abrir = PendingIntent.getActivity(
            this, 0, packageManager.getLaunchIntentForPackage(packageName)!!, PendingIntent.FLAG_IMMUTABLE,
        )
        val parar = PendingIntent.getService(
            this, 1, Intent(this, MapeamentoService::class.java).setAction(ACAO_ENCERRAR), PendingIntent.FLAG_IMMUTABLE,
        )
        val pausarOuRetomar = PendingIntent.getService(
            this, 2,
            Intent(this, MapeamentoService::class.java).setAction(ACAO_PAUSAR),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle(if (Estado.pausado) "Mapeamento pausado" else "Mapeando a rua")
            .setContentText(if (Estado.pausado) "A câmera está livre para outros apps." else "A câmera e o GPS estão em uso.")
            .setContentIntent(abrir)
            .addAction(0, if (Estado.pausado) "Retomar" else "Pausar", pausarOuRetomar)
            .addAction(0, "Encerrar", parar)
            .setOngoing(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build()
    }

    override fun onDestroy() {
        Estado.rodando = false
        Estado.ultimaImagem = null
        principal.removeCallbacks(relogio)
        flutuante?.remover()
        orientacao?.disable()
        getSystemService(LocationManager::class.java).removeUpdates(this)
        Visor.usar(null)
        provedor?.unbindAll()
        captura.shutdown()
        trava?.takeIf { it.isHeld }?.release()
        // a gravação só fecha depois da última análise, que ainda pode mandar salvar
        analise.execute {
            ia?.close()
            ia = null
            contas.execute { gravacao.shutdown() }
            contas.shutdown()
        }
        analise.shutdown()
        super.onDestroy()
    }
}
