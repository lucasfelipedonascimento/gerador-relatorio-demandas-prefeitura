package br.ruaemdia.mapeamento

import android.content.Context
import android.view.ViewGroup
import androidx.camera.core.Preview
import androidx.camera.view.PreviewView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

/** Liga a câmera do serviço à tela, quando as duas existem. Só na thread principal. */
object Visor {
    private var uso: Preview? = null
    private var tela: PreviewView? = null

    fun usar(novo: Preview?) {
        uso?.setSurfaceProvider(null)
        uso = novo
        ligar()
    }

    fun mostrar(view: PreviewView) {
        tela = view
        ligar()
    }

    fun tirar(view: PreviewView) {
        if (tela !== view) return
        tela = null
        uso?.setSurfaceProvider(null)
    }

    private fun ligar() {
        val view = tela ?: return
        uso?.setSurfaceProvider(view.surfaceProvider)
    }
}

class VisorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
    override val shouldUseAndroidLayout = true

    private val previa = PreviewView(context).apply {
        implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        layoutParams = ViewGroup.LayoutParams(-1, -1)
    }

    init {
        addView(previa)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        Visor.mostrar(previa)
    }

    override fun onDetachedFromWindow() {
        Visor.tirar(previa)
        super.onDetachedFromWindow()
    }
}
