"""Função serverless (Vercel): recebe o formulário e devolve DOCX + PDF em base64.

Sem banco e sem armazenamento: tudo é gerado em memória e devolvido na resposta.
"""

import base64
import mimetypes
import os
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from flask import Flask, jsonify, request, send_from_directory  # noqa: E402

from lib.docx_builder import gerar_docx, preparar_imagem  # noqa: E402
from lib.documento import ler_ocorrencias, montar  # noqa: E402
from lib.pdf_builder import gerar_pdf  # noqa: E402
from lib.validators import limpar_legendas, limpar_texto, validar_formulario  # noqa: E402

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # Limite de 5 MB

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")


# Liberam o uso de várias threads pela IA no navegador (na Vercel: vercel.json)
@app.after_request
def _isolamento(resp):
  resp.headers["Cross-Origin-Opener-Policy"] = "same-origin"
  resp.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
  return resp


MAX_FOTOS = 10  # preenchimento sem mapear
MAX_FOTOS_MAPEADO = 200  # documento gerado a partir do mapeamento
LIMITE_RESPOSTA = 3_200_000  # bytes
PRESETS = [(1100, 72), (900, 62), (720, 52), (600, 45), (480, 42), (400, 38)]

# Caminho absoluto robusto para a pasta public na raiz do projeto
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")


# Rota para servir a página inicial (Front-end)
@app.get("/")
def serve_index():
  index_path = os.path.join(PUBLIC_DIR, "index.html")
  if os.path.exists(index_path):
    return send_from_directory(PUBLIC_DIR, "index.html")
  return (
      f"Erro 404: index.html não encontrado no diretório. Caminho procurado:"
      f" {index_path}",
      404,
  )


# Rota para servir arquivos estáticos (CSS, JS, imagens) da pasta public
@app.get("/<path:path>")
def serve_static(path):
  file_path = os.path.join(PUBLIC_DIR, path)
  if os.path.exists(file_path):
    return send_from_directory(PUBLIC_DIR, path)
  return "Not Found", 404


def _slug(texto: str) -> str:
  texto = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
  return re.sub(r"[^A-Za-z0-9]+", "_", texto).strip("_")[:40] or "documento"


def _arquivo_enviado(f) -> bytes | None:
  if f is None or not f.filename:
    return None
  blob = f.read()
  return blob or None


@app.errorhandler(413)
def _muito_grande(_):
  return (
      jsonify(error="As fotos ultrapassam o limite de envio. Envie menos fotos."),
      413,
  )


# Rota da API que processa e gera os arquivos (aceita /gerar e /api/gerar)
@app.post("/gerar")
@app.post("/api/gerar")
def gerar():
  mapeado = request.form.get("mapeado") == "1"
  maximo = MAX_FOTOS_MAPEADO if mapeado else MAX_FOTOS
  # documentos grandes vêm em dois pedidos (um por formato), para a resposta caber na Vercel
  formato = request.form.get("formato")
  formatos = [formato] if formato in ("docx", "pdf") else ["docx", "pdf"]
  dados, erros = validar_formulario(request.form, 40_000 if mapeado else 5000)

  enviadas = [_arquivo_enviado(f) for f in request.files.getlist("fotos")]
  legendas = limpar_legendas(request.form.getlist("legendas"), len(enviadas))
  legendas = [t for b, t in zip(enviadas, legendas) if b]
  fotos_raw = [b for b in enviadas if b]
  if not fotos_raw:
    erros["fotos"] = "Envie ao menos uma foto da demanda."
  elif len(fotos_raw) > maximo:
    erros["fotos"] = f"Máximo de {maximo} fotos."
  print_raw = _arquivo_enviado(request.files.get("print"))
  # registros do mapeamento; apps antigos mandam só o texto em "demanda"
  ocorrencias = ler_ocorrencias(request.form.get("ocorrencias"), len(fotos_raw)) if mapeado else []
  abertura = limpar_texto(request.form.get("abertura", ""), multilinha=True)[:1000]

  if erros:
    return jsonify(errors=erros), 400

  arquivos = {}
  try:
    for i, (max_px, qualidade) in enumerate(PRESETS):
      fotos = [preparar_imagem(b, max_px, qualidade) for b in fotos_raw]
      # nem monta o documento se só as fotos já não cabem
      if i < len(PRESETS) - 1 and sum(len(f[0]) for f in fotos) * len(formatos) > LIMITE_RESPOSTA:
        continue
      print_app = (
          preparar_imagem(print_raw, max_px, qualidade) if print_raw else None
      )
      doc = montar(dados, fotos, print_app, legendas, abertura, ocorrencias, request.form.get("orgao"))
      geradores = {"docx": gerar_docx, "pdf": gerar_pdf}
      arquivos = {f: geradores[f](doc) for f in formatos}
      if sum(map(len, arquivos.values())) <= LIMITE_RESPOSTA:
        break
  except OSError:  # PIL: arquivo corrompido ou inválido
    return (
        jsonify(
            errors={"fotos": "Uma das imagens é inválida ou está corrompida."}
        ),
        400,
    )

  if sum(map(len, arquivos.values())) > LIMITE_RESPOSTA * 1.3:
    return (
        jsonify(error="Arquivos muito grandes. Gere documentos separados ou desmarque fotos."),
        413,
    )

  hoje = datetime.now(timezone(timedelta(hours=-3))).strftime("%Y%m%d")
  base = f"Solicitacao_{_slug(dados['nome'])}_{hoje}"
  b64 = lambda b: base64.b64encode(b).decode("ascii")  # noqa: E731
  return jsonify({
      f: {"filename": f"{base}.{f}", "base64": b64(blob)} for f, blob in arquivos.items()
  })


@app.errorhandler(Exception)
def _erro(e):
  from werkzeug.exceptions import HTTPException

  if isinstance(e, HTTPException):
    return jsonify(error=e.description), e.code
  app.logger.exception("Falha ao gerar documento")
  return jsonify(error="Não foi possível gerar o documento. Tente novamente."), 500