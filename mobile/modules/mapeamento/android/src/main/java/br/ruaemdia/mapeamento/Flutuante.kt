package br.ruaemdia.mapeamento

import android.annotation.SuppressLint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

/** Botão sobre os outros apps, o painel que ele abre e o aviso de novo registro. */
class Flutuante(private val servico: MapeamentoService) {
    private val c = servico
    private val janelas = c.getSystemService(WindowManager::class.java)

    private var botao: View? = null
    private var painel: View? = null
    private var aviso: View? = null
    private var contador: TextView? = null
    private var rua: TextView? = null
    private var local: TextView? = null
    private var total: TextView? = null
    private var rotulo: TextView? = null
    private var situacao: TextView? = null
    private var pausar: TextView? = null
    private var marcar: TextView? = null
    private var circulo: GradientDrawable? = null
    private var miniPausa: ImageView? = null

    private val posicaoBotao = parametros(c.dp(92), c.dp(148)).apply {
        gravity = Gravity.TOP or Gravity.START
        x = c.resources.displayMetrics.widthPixels - c.dp(92)
        y = c.resources.displayMetrics.heightPixels * 55 / 100
    }
    private val tirarAviso = Runnable { fecharAviso() }

    private fun parametros(largura: Int, altura: Int, extras: Int = 0) = WindowManager.LayoutParams(
        largura, altura,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or extras,
        PixelFormat.TRANSLUCENT,
    )

    fun mostrar() {
        if (botao != null || !Settings.canDrawOverlays(c)) return
        botao = criarBotao().also { janelas.addView(it, posicaoBotao) }
        atualizar()
    }

    fun remover() {
        fecharAviso()
        fecharPainel()
        botao?.let { janelas.removeView(it) }
        botao = null
    }

    fun atualizar() {
        val n = Estado.encontradas
        val parado = Estado.pausado
        contador?.text = n.toString()
        botao?.contentDescription = "Abrir o Rua em Dia, $n problemas" + if (parado) ", pausado" else ""
        circulo?.setColor(if (parado) Cor.suave else Cor.azul)
        miniPausa?.apply {
            setImageResource(if (parado) R.drawable.retomar else R.drawable.pausar)
            background = c.forma(if (parado) Cor.sol else Cor.branco, 24, 1, Cor.linha)
            contentDescription = if (parado) "Retomar o mapeamento" else "Pausar o mapeamento"
        }
        marcar?.alpha = if (parado) 0.4f else 1f
        if (painel == null) return
        val e = Estado.endereco
        rua?.text = e?.rua ?: if (Estado.posicao == null) "Procurando sua localização…" else "Fora da área coberta"
        local?.text = e?.let { "${it.bairro}   CEP ${it.cepFormatado}" } ?: "Os endereços são só de João Pessoa."
        total?.text = n.toString()
        rotulo?.text = if (n == 1) "problema hoje" else "problemas hoje"
        situacao?.text = Estado.situacao() + if (Estado.msUltima > 0) " · ${Estado.msUltima} ms" else ""
        pausar?.text = if (parado) "Retomar" else "Pausar"
    }

    // ---------- botão ----------
    @SuppressLint("ClickableViewAccessibility")
    private fun criarBotao(): View {
        val fundo = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(Cor.azul)
            setStroke(c.dp(3), Cor.branco)
        }.also { circulo = it }
        val bola = FrameLayout(c).apply {
            background = fundo
            elevation = c.dp(6).toFloat()
            addView(ImageView(c).apply { setImageResource(R.drawable.simbolo) }, FrameLayout.LayoutParams(c.dp(46), c.dp(46), Gravity.CENTER))
        }
        contador = c.texto("0", 15f, Cor.tinta, true).apply {
            gravity = Gravity.CENTER
            minWidth = c.dp(30)
            setPadding(c.dp(6), 0, c.dp(6), 0)
            background = c.forma(Cor.sol, 15)
            elevation = c.dp(8).toFloat()
        }
        val mini = ImageView(c).apply {
            setPadding(c.dp(12), c.dp(12), c.dp(12), c.dp(12))
            elevation = c.dp(6).toFloat()
            setOnClickListener { servico.pausar(!Estado.pausado) }
        }.also { miniPausa = it }
        val raiz = FrameLayout(c).apply {
            addView(bola, FrameLayout.LayoutParams(c.dp(70), c.dp(70), Gravity.TOP or Gravity.END).apply {
                setMargins(0, c.dp(12), c.dp(10), 0)
            })
            // pausar sem abrir o painel, como nos gravadores de tela
            addView(mini, FrameLayout.LayoutParams(c.dp(48), c.dp(48), Gravity.TOP or Gravity.END).apply {
                setMargins(0, c.dp(90), c.dp(21), 0)
            })
            addView(contador, FrameLayout.LayoutParams(-2, c.dp(30), Gravity.TOP or Gravity.START))
            isClickable = true
            setOnClickListener { abrirPainel() }
        }
        arrastar(raiz)
        return raiz
    }

    /** Toque abre o painel; arrastar muda o botão de lugar. */
    @SuppressLint("ClickableViewAccessibility")
    private fun arrastar(alvo: View) {
        val folga = ViewConfiguration.get(c).scaledTouchSlop
        var x0 = 0f
        var y0 = 0f
        var px = 0
        var py = 0
        var moveu = false
        alvo.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    x0 = ev.rawX; y0 = ev.rawY; px = posicaoBotao.x; py = posicaoBotao.y; moveu = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = ev.rawX - x0
                    val dy = ev.rawY - y0
                    if (moveu || abs(dx) > folga || abs(dy) > folga) {
                        moveu = true
                        val tela = c.resources.displayMetrics
                        posicaoBotao.x = (px + dx.toInt()).coerceIn(0, tela.widthPixels - posicaoBotao.width)
                        posicaoBotao.y = (py + dy.toInt()).coerceIn(0, tela.heightPixels - posicaoBotao.height)
                        janelas.updateViewLayout(v, posicaoBotao)
                    }
                }
                MotionEvent.ACTION_UP -> if (!moveu) v.performClick()
            }
            true
        }
    }

    // ---------- painel ----------
    private fun abrirPainel() {
        if (painel != null) {
            fecharPainel()
            return
        }
        fecharAviso()
        mostrarPainel(conteudoPrincipal())
        atualizar()
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun mostrarPainel(conteudo: View, larguraMax: Int = 380) {
        fecharPainel()
        val largura = minOf(c.resources.displayMetrics.widthPixels - c.dp(32), c.dp(larguraMax))
        val cartao = FrameLayout(c).apply {
            background = c.forma(Cor.branco, 24, 1, Cor.linha)
            setPadding(c.dp(14), c.dp(14), c.dp(14), c.dp(14))
            addView(conteudo)
            // tocar fora recolhe
            setOnTouchListener { _, ev ->
                if (ev.actionMasked == MotionEvent.ACTION_OUTSIDE) fecharPainel()
                false
            }
        }
        val p = parametros(largura, -2, WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            y = c.dp(24)
        }
        janelas.addView(cartao, p)
        painel = cartao
        botao?.visibility = View.GONE
    }

    private fun fecharPainel() {
        painel?.let { janelas.removeView(it) }
        painel = null
        botao?.visibility = View.VISIBLE
    }

    private fun conteudoPrincipal(): View {
        rua = c.texto("", 21f, Cor.branco, true)
        local = c.texto("", 14f, Cor.branco)
        val moldura = c.coluna(rua!!, local!!, espaco = 4).apply {
            background = c.forma(Cor.azul, 10, 2, Cor.branco)
            setPadding(c.dp(14), c.dp(11), c.dp(14), c.dp(12))
        }
        val placa = FrameLayout(c).apply {
            background = c.forma(Cor.azul, 14)
            setPadding(c.dp(5), c.dp(5), c.dp(5), c.dp(5))
            addView(moldura)
        }

        total = c.texto("0", 36f, Cor.azul, true)
        situacao = c.texto("", 14f, Cor.suave)
        rotulo = c.texto("problemas hoje", 16f, forte = true)
        val recolher = c.texto("⌄", 26f, Cor.tinta, true).apply {
            gravity = Gravity.CENTER
            contentDescription = "Recolher para o botão"
            setOnClickListener { fecharPainel() }
        }
        val meio = LinearLayout(c).apply {
            gravity = Gravity.CENTER_VERTICAL
            addView(total)
            addView(
                c.coluna(rotulo!!, situacao!!, espaco = 0),
                LinearLayout.LayoutParams(0, -2, 1f).apply { marginStart = c.dp(10) },
            )
            addView(recolher, LinearLayout.LayoutParams(c.dp(48), c.dp(48)))
        }

        fun acao(rotulo: String, f: () -> Unit) = c.botao(rotulo, Cor.ceu, Cor.azulEscuro, f).apply {
            minHeight = c.dp(70)
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        pausar = acao("Pausar") { servico.pausar(!Estado.pausado) }
        marcar = acao("Marcar") { escolherTipo() }
        val acoes = c.linhaIgual(
            marcar!!,
            pausar!!,
            acao("Encerrar") { servico.stopSelf() },
        )
        return c.coluna(placa, meio, acoes, espaco = 14)
    }

    private fun escolherTipo() {
        if (Estado.pausado) {
            avisar("Mapeamento pausado", "Retome para marcar")
            return
        }
        val quadro = servico.quadroAtual() // congela a cena no instante do toque
        if (quadro == null) {
            avisar("A câmera ainda não está pronta", null)
            return
        }
        val botoes = TIPOS.map { (tipo, nome) ->
            c.botao(nome, Cor.ceu, Cor.azulEscuro) {
                fecharPainel()
                servico.marcar(tipo, quadro)
            }
        }
        // deitado a tela é baixa: painel mais largo e com quatro colunas para caber
        val deitado = c.resources.displayMetrics.run { widthPixels > heightPixels }
        val linhas = botoes.chunked(if (deitado) 4 else 2).map { c.linhaIgual(*it.toTypedArray()) }
        val cancelar = c.botao("Cancelar", Cor.branco, Cor.azul) { fecharPainel() }
        val titulo = c.texto("O que você viu?", 20f, forte = true)
        mostrarPainel(c.coluna(titulo, *linhas.toTypedArray(), cancelar), if (deitado) 560 else 380)
    }

    // ---------- aviso ----------
    fun avisar(titulo: String, detalhe: String?) {
        if (botao == null) return
        fecharAviso()
        val caixa = c.coluna(
            c.texto(titulo, 15f, Cor.branco, true),
            c.texto(detalhe?.let { "$it, agora" } ?: "agora", 13f, Cor.branco),
            espaco = 0,
        ).apply {
            background = c.forma(Cor.tinta, 14)
            setPadding(c.dp(14), c.dp(10), c.dp(14), c.dp(10))
            setOnClickListener { fecharAviso() }
        }
        val p = parametros(-2, -2).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = c.dp(96)
        }
        janelas.addView(caixa, p)
        aviso = caixa
        caixa.postDelayed(tirarAviso, 3000)
        atualizar()
    }

    private fun fecharAviso() {
        aviso?.let {
            it.removeCallbacks(tirarAviso)
            janelas.removeView(it)
        }
        aviso = null
    }
}
