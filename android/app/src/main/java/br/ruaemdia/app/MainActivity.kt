package br.ruaemdia.app

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Tela única do protótipo: permissões, começar/encerrar, andamento e registros. */
class MainActivity : Activity() {
    private val principal = Handler(Looper.getMainLooper())
    private lateinit var permissoes: LinearLayout
    private lateinit var comecar: TextView
    private lateinit var andamento: LinearLayout
    private lateinit var medidas: TextView
    private lateinit var visao: ImageView
    private lateinit var lista: LinearLayout
    private var listados = -1

    private val relogio = object : Runnable {
        override fun run() {
            atualizar()
            principal.postDelayed(this, 1000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        permissoes = coluna()
        comecar = botao("Começar a mapear") { alternar() }
        medidas = texto("", 15f, Cor.suave)
        visao = ImageView(this).apply {
            adjustViewBounds = true
            maxHeight = dp(260)
            contentDescription = "Última imagem vista pela câmera"
        }
        andamento = coluna(medidas, visao)
        lista = coluna()

        val titulo = coluna(
            texto("Rua em Dia", 30f, Cor.azul, true),
            texto("Protótipo do mapeamento em segundo plano", 15f, Cor.suave),
            espaco = 2,
        )
        val apagar = botao("Apagar registros", Cor.ceu, Cor.azulEscuro) { confirmarApagar() }
        val tudo = coluna(titulo, permissoes, comecar, andamento, texto("Registros", 20f, forte = true), lista, apagar, espaco = 16)
        tudo.setPadding(dp(20), dp(20), dp(20), dp(28))
        val rolagem = ScrollView(this).apply { addView(tudo) }
        // a partir do Android 15 o conteúdo vai até as bordas: afasta das barras do sistema
        rolagem.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val b = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                v.setPadding(b.left, b.top, b.right, b.bottom)
            }
            insets
        }
        setContentView(rolagem)
    }

    override fun onResume() {
        super.onResume()
        Estado.appVisivel = true
        listados = -1
        montarPermissoes()
        principal.post(relogio)
    }

    override fun onPause() {
        Estado.appVisivel = false
        principal.removeCallbacks(relogio)
        super.onPause()
    }

    override fun onRequestPermissionsResult(codigo: Int, nomes: Array<out String>, resultados: IntArray) {
        montarPermissoes()
    }

    private fun tem(nome: String) = ContextCompat.checkSelfPermission(this, nome) == PackageManager.PERMISSION_GRANTED
    private fun pronto() = tem(Manifest.permission.CAMERA) && tem(Manifest.permission.ACCESS_FINE_LOCATION) &&
        Settings.canDrawOverlays(this)

    private fun montarPermissoes() {
        permissoes.removeAllViews()
        fun item(nome: String, motivo: String, ok: Boolean, pedir: () -> Unit) {
            if (ok) return
            val cartao = coluna(
                texto(nome, 17f, forte = true),
                texto(motivo, 14f, Cor.suave),
                botao("Permitir", Cor.ceu, Cor.azulEscuro, pedir),
                espaco = 8,
            ).apply {
                background = forma(Cor.branco, 18, 1, Cor.linha)
                setPadding(dp(16), dp(14), dp(16), dp(14))
            }
            permissoes.addView(cartao, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
        }
        item("Câmera", "Para ver a rua.", tem(Manifest.permission.CAMERA)) {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 1)
        }
        item("Localização precisa", "Para saber a rua de cada problema.", tem(Manifest.permission.ACCESS_FINE_LOCATION)) {
            requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), 2)
        }
        item("Aparecer sobre outros apps", "Para o botão flutuante.", Settings.canDrawOverlays(this)) {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        if (Build.VERSION.SDK_INT >= 33) {
            item("Notificações (recomendado)", "Para avisar que está gravando e permitir encerrar.", tem(Manifest.permission.POST_NOTIFICATIONS)) {
                requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 3)
            }
        }
    }

    private fun alternar() {
        val servico = Intent(this, MapeamentoService::class.java)
        if (Estado.rodando) {
            stopService(servico)
        } else if (!pronto()) {
            Toast.makeText(this, "Libere as permissões acima antes de começar.", Toast.LENGTH_LONG).show()
        } else {
            ContextCompat.startForegroundService(this, servico)
            Toast.makeText(this, "Mapeando. Pode abrir outro app.", Toast.LENGTH_LONG).show()
        }
        principal.postDelayed({ atualizar() }, 300)
    }

    private fun atualizar() {
        comecar.text = if (Estado.rodando) "Encerrar" else "Começar a mapear"
        comecar.alpha = if (Estado.rodando || pronto()) 1f else 0.45f
        andamento.visibility = if (Estado.rodando) View.VISIBLE else View.GONE
        if (Estado.rodando) {
            medidas.text = listOf(
                Estado.situacao(),
                "Rua: ${Estado.endereco?.rua ?: "—"}",
                "Análises: ${Estado.analises} (${Estado.analisesForaDaTela} com o app fora da tela)",
                "Tempo da última análise: ${Estado.msUltima} ms",
                "Temperatura da bateria: ${temperatura()}",
            ).joinToString("\n")
            visao.setImageBitmap(Estado.ultimaImagem)
        }
        montarLista()
    }

    private fun temperatura(): String {
        val t = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            ?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
        return if (t == 0) "—" else String.format(Locale("pt", "BR"), "%.1f °C", t / 10.0)
    }

    private fun montarLista() {
        val registros = Registros.todos(this)
        if (registros.size == listados) return
        listados = registros.size
        lista.removeAllViews()
        if (registros.isEmpty()) lista.addView(texto("Nenhum problema registrado ainda.", 15f, Cor.suave))
        val hora = SimpleDateFormat("dd/MM HH:mm", Locale.US)
        for (r in registros.asReversed().take(50)) {
            val foto = ImageView(this).apply {
                scaleType = ImageView.ScaleType.CENTER_CROP
                setImageBitmap(BitmapFactory.decodeFile(r.foto(context).path, BitmapFactory.Options().apply { inSampleSize = 4 }))
            }
            val e = r.endereco
            val detalhes = coluna(
                texto("${TIPOS[r.tipo]} · ${if (r.origem == "ia") "${(r.conf * 100).toInt()}%" else "marcado"}", 16f, forte = true),
                texto(e?.let { "${it.rua}, ${it.bairro}" } ?: "Sem endereço", 14f, Cor.suave),
                texto(hora.format(Date(r.t)), 13f, Cor.suave),
                espaco = 2,
            )
            val linha = LinearLayout(this).apply {
                gravity = Gravity.CENTER_VERTICAL
                background = forma(Cor.branco, 16, 1, Cor.linha)
                setPadding(dp(10), dp(10), dp(10), dp(10))
                addView(foto, LinearLayout.LayoutParams(dp(84), dp(84)))
                addView(detalhes, LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = dp(12) })
            }
            lista.addView(linha, LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(10) })
        }
    }

    private fun confirmarApagar() {
        if (Estado.rodando) {
            Toast.makeText(this, "Encerre o mapeamento antes de apagar.", Toast.LENGTH_LONG).show()
            return
        }
        AlertDialog.Builder(this)
            .setMessage("Apagar todos os registros e fotos deste protótipo?")
            .setPositiveButton("Apagar") { _, _ ->
                Registros.apagarTudo(this)
                listados = -1
                atualizar()
            }
            .setNegativeButton("Cancelar", null)
            .show()
    }
}
