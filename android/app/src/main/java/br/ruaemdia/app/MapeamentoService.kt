package br.ruaemdia.app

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
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max
import kotlin.math.min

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

    fun gpsBom(): Boolean {
        val p = posicao ?: return false
        val idade = (SystemClock.elapsedRealtimeNanos() - p.elapsedRealtimeNanos) / 1_000_000
        return p.accuracy <= PRECISAO_MAX && idade < IDADE_MAX
    }

    fun situacao(): String = when {
        falha != null -> falha!!
        pausado -> "Mapeamento pausado"
        !cameraAberta -> "Câmera indisponível"
        !iaPronta -> "Preparando o reconhecimento…"
        posicao == null -> "Esperando o GPS"
        !gpsBom() -> "Sinal de GPS fraco"
        else -> "Mapeando agora"
    }

    private const val PRECISAO_MAX = 60f // m
    private const val IDADE_MAX = 60_000 // ms
}

private const val INTERVALO = 700L // ms entre análises
private const val INTERVALO_IMAGEM = 500L // ms entre imagens guardadas
private const val CONF_DIRETA = 0.65f // acima disso basta um quadro; abaixo, 2 dos últimos 3
private const val RAIO_REPETIDO = 20.0 // m
private const val FOLGA_CONTINUA = 5000L // ms sem ver até considerar que passou
private const val RAIO_CONTINUO = 60.0 // m
private const val CANAL = "mapeamento"
private const val AVISO = 1
const val ACAO_ENCERRAR = "br.ruaemdia.app.ENCERRAR"
private const val TAG = "RuaEmDia"

/**
 * Serviço em primeiro plano: é o que mantém câmera, GPS e IA funcionando com outro app na frente.
 * Precisa ser iniciado com a tela do Rua em Dia aberta (regra do Android para câmera).
 */
class MapeamentoService : LifecycleService(), LocationListener {
    private val principal = Handler(Looper.getMainLooper())
    private val analise = Executors.newSingleThreadExecutor() // IA e gravação, uma coisa por vez
    private val captura = Executors.newSingleThreadExecutor() // câmera: não espera a IA
    private val analisando = AtomicBoolean(false)
    private var flutuante: Flutuante? = null
    private var trava: PowerManager.WakeLock? = null
    private var orientacao: OrientationEventListener? = null
    private var provedor: ProcessCameraProvider? = null
    private var iniciado = false

    // usados somente na thread de análise
    private var ia: Ia? = null
    private var enderecos: Enderecos? = null
    private val historico = ArrayDeque<List<String>>()
    private class Visto(val quando: Long, val registro: Registro)
    private val vistos = HashMap<String, Visto>()
    private var inicioAnalise = 0L // thread da câmera
    private var inicioImagem = 0L // thread da câmera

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
            ultimaImagem = null
        }
        trava = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ruaemdia:mapeamento")
            .apply { acquire(6 * 60 * 60 * 1000L) }

        analise.execute {
            try {
                Estado.encontradas = hoje().size
                enderecos = Enderecos(this)
                ia = Ia(this)
                Estado.iaPronta = true
            } catch (e: Throwable) {
                Log.e(TAG, "falha ao preparar", e)
                Estado.falha = "Sem reconhecimento: use Marcar"
            }
        }
        flutuante = Flutuante(this).also { it.mostrar() }
        principal.post(relogio)
        ligarGps()
        ligarCamera()
    }

    private fun hoje(): List<Registro> {
        val dia = diaDe(System.currentTimeMillis())
        return Registros.todos(this).filter { diaDe(it.t) == dia }
    }

    // ---------- localização ----------
    private fun ligarGps() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return
        val gps = getSystemService(LocationManager::class.java)
        gps.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
    }

    override fun onLocationChanged(location: Location) {
        Estado.posicao = location
        analise.execute { Estado.endereco = enderecos?.buscar(location.latitude, location.longitude) }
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
            if (!Estado.rodando) return@addListener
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
                val camera = p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, uso)
                camera.cameraInfo.cameraState.observe(this) { Estado.cameraAberta = it.type == CameraState.Type.OPEN }
                acompanharOrientacao(uso)
            } catch (e: Exception) {
                Log.e(TAG, "falha na câmera", e)
                Estado.falha = "Não foi possível abrir a câmera"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    /** A foto sai em pé ou deitada conforme o celular está no suporte, e não conforme o app na tela. */
    private fun acompanharOrientacao(uso: ImageAnalysis) {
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
        if (agora - inicioImagem < INTERVALO_IMAGEM) {
            imagem.close()
            return
        }
        inicioImagem = agora
        try {
            val quadro = imagem.use { emPe(it) }
            Estado.ultimaImagem = quadro
            Estado.ultimaImagemEm = agora
            // pausado não analisa, mas continua guardando a imagem para o "Marcar"
            if (Estado.pausado || !Estado.iaPronta) return
            if (agora - inicioAnalise < INTERVALO || !analisando.compareAndSet(false, true)) return
            inicioAnalise = agora
            val pos = Estado.posicao.takeIf { Estado.gpsBom() } // onde a foto foi tirada
            analise.execute { analisar(quadro, pos) }
        } catch (e: Exception) {
            analisando.set(false)
            Log.w(TAG, "falha na captura", e)
        }
    }

    private fun analisar(quadro: Bitmap, pos: Location?) {
        try {
            val modelo = ia ?: return
            val inicio = SystemClock.elapsedRealtime()
            val achados = modelo.analisar(quadro)
            Estado.msUltima = SystemClock.elapsedRealtime() - inicio
            Estado.analises++
            if (!Estado.appVisivel) Estado.analisesForaDaTela++
            aplicarRegras(achados, quadro, pos)
        } catch (e: Exception) {
            Log.w(TAG, "falha na análise", e)
        } finally {
            analisando.set(false)
        }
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
    private fun aplicarRegras(achados: List<Achado>, quadro: Bitmap, pos: Location?) {
        historico.addLast(achados.map { it.tipo })
        if (historico.size > 3) historico.removeFirst()
        if (pos == null) return
        for (a in achados) {
            if (a.conf < CONF_DIRETA && historico.count { a.tipo in it } < 2) continue
            val agora = System.currentTimeMillis()
            val visto = vistos[a.tipo]
            // visto sem interrupção enquanto o carro anda também é o mesmo problema
            val continuo = visto != null && agora - visto.quando < FOLGA_CONTINUA && perto(visto.registro, pos, RAIO_CONTINUO)
            val igual = if (continuo) visto!!.registro
            else hoje().find { it.tipo == a.tipo && perto(it, pos, RAIO_REPETIDO) }
            if (igual != null) {
                vistos[a.tipo] = Visto(agora, igual)
                // mesma ocorrência vista melhor: troca só a foto
                if (igual.origem == "ia" && a.conf > igual.conf + 0.1f) {
                    igual.conf = a.conf
                    Registros.salvar(this, igual, quadro)
                }
                continue
            }
            vistos[a.tipo] = Visto(agora, gravar(a.tipo, a.conf, "ia", quadro, pos))
        }
    }

    private fun perto(r: Registro, pos: Location, raio: Double) =
        r.lat != null && r.lon != null && metros(r.lat, r.lon, pos.latitude, pos.longitude) < raio

    private fun gravar(tipo: String, conf: Float, origem: String, quadro: Bitmap, pos: Location?): Registro {
        val endereco = pos?.let { enderecos?.buscar(it.latitude, it.longitude) }
        val r = Registro(
            UUID.randomUUID().toString(), tipo, conf, System.currentTimeMillis(),
            pos?.latitude, pos?.longitude, endereco, origem,
        )
        Registros.salvar(this, r, quadro)
        Estado.encontradas = hoje().size
        vibrar()
        principal.post { flutuante?.avisar("${TIPOS[tipo]} registrado", endereco?.bairro) }
        return r
    }

    private fun vibrar() {
        @Suppress("DEPRECATION")
        val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        v.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE))
    }

    // ---------- comandos do botão flutuante ----------
    fun marcar(tipo: String, quadro: Bitmap) {
        val pos = Estado.posicao.takeIf { Estado.gpsBom() }
        analise.execute {
            try {
                gravar(tipo, 1f, "manual", quadro, pos)
            } catch (e: Exception) {
                Log.e(TAG, "falha ao salvar", e)
                principal.post { flutuante?.avisar("Não foi possível salvar", "O celular pode estar sem espaço") }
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
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val parar = PendingIntent.getService(
            this, 1, Intent(this, MapeamentoService::class.java).setAction(ACAO_ENCERRAR), PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle("Mapeando a rua")
            .setContentText("A câmera e o GPS estão em uso.")
            .setContentIntent(abrir)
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
        provedor?.unbindAll()
        captura.shutdown()
        trava?.takeIf { it.isHeld }?.release()
        analise.execute { ia?.close(); ia = null }
        analise.shutdown()
        super.onDestroy()
    }
}
