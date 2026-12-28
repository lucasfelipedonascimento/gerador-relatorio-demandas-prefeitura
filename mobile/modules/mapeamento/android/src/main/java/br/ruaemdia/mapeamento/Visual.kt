package br.ruaemdia.mapeamento

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView

/** Cores do PWA (public/css/app.css) e atalhos para montar as telas em código. */
object Cor {
    val azul = Color.parseColor("#1546D6")
    val azulEscuro = Color.parseColor("#0B2F9E")
    val tinta = Color.parseColor("#0C1A3A")
    val sol = Color.parseColor("#FFB81C")
    val suave = Color.parseColor("#47557A")
    val linha = Color.parseColor("#CFDAF0")
    val ceu = Color.parseColor("#DBE7FF")
    val branco = Color.WHITE
}

fun Context.dp(v: Int) = (v * resources.displayMetrics.density).toInt()

fun Context.forma(cor: Int, raio: Int, borda: Int = 0, corBorda: Int = 0) = GradientDrawable().apply {
    setColor(cor)
    cornerRadius = dp(raio).toFloat()
    if (borda > 0) setStroke(dp(borda), corBorda)
}

fun Context.texto(conteudo: String, tamanho: Float, cor: Int = Cor.tinta, forte: Boolean = false) = TextView(this).apply {
    text = conteudo
    textSize = tamanho
    setTextColor(cor)
    if (forte) typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
}

/** Botão como TextView, para ficar igual ao desenho sem depender do tema do sistema. */
fun Context.botao(rotulo: String, fundo: Int = Cor.azul, cor: Int = Cor.branco, aoTocar: () -> Unit) =
    texto(rotulo, 16f, cor, true).apply {
        gravity = Gravity.CENTER
        minHeight = dp(52)
        setPadding(dp(14), dp(10), dp(14), dp(10))
        background = forma(fundo, 16)
        isClickable = true
        isFocusable = true
        setOnClickListener { aoTocar() }
    }

fun Context.coluna(vararg filhos: View, espaco: Int = 10) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    filhos.forEachIndexed { i, v ->
        addView(v, LinearLayout.LayoutParams(-1, -2).apply { if (i > 0) topMargin = dp(espaco) })
    }
}

/** Itens lado a lado com a mesma largura. */
fun Context.linhaIgual(vararg filhos: View, espaco: Int = 10) = LinearLayout(this).apply {
    orientation = LinearLayout.HORIZONTAL
    filhos.forEachIndexed { i, v ->
        addView(v, LinearLayout.LayoutParams(0, -1, 1f).apply { if (i > 0) marginStart = dp(espaco) })
    }
}
