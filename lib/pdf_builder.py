"""Monta o PDF com ReportLab (na Vercel não há Word nem LibreOffice)."""
import io
import os
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether,
                                NextPageTemplate, PageBreak, PageTemplate, Paragraph, Spacer, Table,
                                TableStyle)

from lib import documento as d

FONTES = os.path.join(d.ROOT, "assets", "fonts")
NORMAL, FORTE, SEMI = "Barlow", "Barlow-SemiBold", "BarlowSemi"
for nome, arquivo in ((NORMAL, "Barlow-Regular"), (FORTE, "Barlow-SemiBold"), (SEMI, "BarlowSemiCondensed-Bold")):
    pdfmetrics.registerFont(TTFont(nome, os.path.join(FONTES, f"{arquivo}.ttf")))
pdfmetrics.registerFontFamily(NORMAL, normal=NORMAL, bold=FORTE, italic=NORMAL, boldItalic=FORTE)
_GLIFOS = pdfmetrics.getFont(NORMAL).face.charToGlyph

PAGINA_L, PAGINA_A = A4
MARGEM = 36
LARGURA = PAGINA_L - 2 * MARGEM
VAO = 10
LARGURA_CARTAO = (LARGURA - VAO) / 2


def _limpo(texto) -> str:
    """Descarta caracteres que a fonte não tem (ex.: emojis) para não gerar quadradinhos."""
    return "".join(" " if c in "\t\u00a0" else c for c in str(texto) if c in "\n\t\u00a0" or ord(c) in _GLIFOS)


def _p(texto, fonte=NORMAL, tam=10.5, cor=d.TINTA, entre=1.32, **extra) -> Paragraph:
    estilo = ParagraphStyle("p", fontName=fonte, fontSize=tam, leading=tam * entre, textColor=HexColor(cor), **extra)
    return Paragraph(escape(_limpo(texto)).replace("\n", "<br/>"), estilo)


def _imagem(c, foto, x, y, largura, altura):
    """Encaixa a foto inteira no retângulo, sem cortar."""
    blob, w, h = foto
    esc = min(largura / w, altura / h)
    c.drawImage(ImageReader(io.BytesIO(blob)), x + (largura - w * esc) / 2, y + (altura - h * esc) / 2,
                w * esc, h * esc)


def _logo(c, x, y, lado):
    c.drawImage(d.LOGO, x, y, lado, lado, mask="auto")


def _tabela(dados, larguras, estilo, **extra) -> Table:
    base = [("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]
    return Table(dados, colWidths=larguras, style=TableStyle(base + estilo), **extra)


# ---------- capa ----------
class Cabecalho(Flowable):
    """Marca e, quando houver, o número do protocolo."""

    def __init__(self, protocolo):
        super().__init__()
        self.protocolo = _limpo(protocolo)

    def wrap(self, *_):
        return LARGURA, 42

    def draw(self):
        c = self.canv
        _logo(c, 0, 2, 39)
        c.setFillColor(HexColor(d.TINTA))
        c.setFont(SEMI, 20)
        c.drawString(48, 22, "Rua em Dia")
        c.setFillColor(HexColor(d.SUAVE))
        c.setFont(NORMAL, 9)
        c.drawString(48, 9, d.LEMA)
        if not self.protocolo:
            return
        tam = 12
        while tam > 7 and pdfmetrics.stringWidth(self.protocolo, SEMI, tam) > 190:
            tam -= 0.5
        caixa = max(112, pdfmetrics.stringWidth(self.protocolo, SEMI, tam) + 22)
        c.setStrokeColor(HexColor(d.LINHA))
        c.setDash(4, 3)
        c.roundRect(LARGURA - caixa, 3, caixa, 37, 6)
        c.setDash()
        c.setFont(FORTE, 7.5)
        c.drawString(LARGURA - caixa + 11, 27, "PROTOCOLO")
        c.setFillColor(HexColor(d.TINTA))
        c.setFont(SEMI, tam)
        c.drawString(LARGURA - caixa + 11, 11, self.protocolo)


def _quadro(doc):
    linhas, spans = [], []
    for y, linha in enumerate(d.campos(doc)):
        celulas, x = [], 0
        for rotulo, valor, colunas in linha:
            celulas.append([_p(rotulo.upper(), FORTE, 7.5, d.SUAVE), _p(valor, FORTE, 10.5)])
            celulas.extend([""] * (colunas - 1))
            if colunas > 1:
                spans.append(("SPAN", (x, y), (x + colunas - 1, y)))
            x += colunas
        linhas.append(celulas)
    return _tabela(linhas, [LARGURA / 3] * 3, spans + [
        ("BACKGROUND", (0, 0), (-1, -1), HexColor(d.FUNDO)), ("ROUNDEDCORNERS", [8] * 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 12), ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, 0), 10), ("BOTTOMPADDING", (0, -1), (-1, -1), 11),
    ])


def _totais(doc):
    caixas = [_tabela([[_p(v, SEMI, 21, d.SOL, 1.15)], [_p(rotulo, cor="#ffffff", tam=9)]], [(LARGURA - 2 * VAO) / 3], [
        ("BACKGROUND", (0, 0), (-1, -1), HexColor(d.AZUL_ESCURO)), ("ROUNDEDCORNERS", [8] * 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 11), ("TOPPADDING", (0, 0), (-1, 0), 6),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 8)]) for v, rotulo in d.totais(doc)]
    largura = (LARGURA - 2 * VAO) / 3
    return _tabela([[caixas[0], "", caixas[1], "", caixas[2]]], [largura, VAO, largura, VAO, largura], [])


class Secao(Flowable):
    """Título com um fio até a margem."""

    def __init__(self, titulo):
        super().__init__()
        self.titulo = titulo

    def wrap(self, *_):
        return LARGURA, 20

    def draw(self):
        c = self.canv
        c.setFillColor(HexColor(d.AZUL_ESCURO))
        c.setFont(SEMI, 14)
        c.drawString(0, 6, self.titulo)
        c.setStrokeColor(HexColor(d.LINHA))
        c.line(pdfmetrics.stringWidth(self.titulo, SEMI, 14) + 9, 10, LARGURA, 10)


def _resumo(doc):
    def linha(n, tipo, local, foto, fonte=NORMAL, cor=d.TINTA):
        return [_p(n, FORTE, 10, cor), _p(tipo, fonte, 10, cor), _p(local, fonte, 10, cor),
                _p(foto, fonte, 10, d.SUAVE, alignment=2)]
    linhas = [linha("Nº", "Problema", "Local", "Foto", FORTE, d.SUAVE)]
    linhas += [linha(i["n"], d.tipo_no_resumo(i), i["local"], d.numeros_das_fotos(i)) for i in doc["itens"]]
    return _tabela(linhas, [26, (LARGURA - 66) * 0.46, (LARGURA - 66) * 0.54, 40], [
        ("LINEBELOW", (0, 0), (-1, -1), 0.75, HexColor(d.LINHA)),
        ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ], repeatRows=1)


def _assinatura(nome):
    t = _tabela([[_p(nome, alignment=1)]], [240], [
        ("LINEABOVE", (0, 0), (-1, -1), 0.75, HexColor(d.TINTA)), ("TOPPADDING", (0, 0), (-1, -1), 4)])
    t.hAlign = "CENTER"
    return KeepTogether([Spacer(1, 42), t])


# ---------- fotos ----------
class Cartao(Flowable):
    ALTURA_FOTO = 200

    def __init__(self, foto, item=None, legenda="", largura=LARGURA_CARTAO):
        super().__init__()
        self.foto, self.item, self.largura = foto, item, largura
        interna = largura - 18
        self.partes = []
        if item:
            self.titulo = _p(item["tipo"], SEMI, 12, entre=1.15)
            self.titulo.wrap(interna - 24, 999)
            self.partes.append(_p(item["onde"], FORTE, 10))
            if item["gravidade"]:
                self.partes.append(_p(item["gravidade"], FORTE, 9, d.ALERTA))
            detalhe = " · ".join(x for x in (item["quando"], f"já registrado em {item['anterior']}" if item["anterior"] else "", item["coord"] if item["rua"] else "") if x)
            if detalhe:
                self.partes.append(_p(detalhe, tam=8.5, cor=d.SUAVE))
            if item["obs"]:
                self.partes.append(_p(f"Obs.: {item['obs']}", tam=8.5))
        elif legenda:
            self.partes.append(_p(legenda, tam=9, alignment=1))
        alturas = [p.wrap(interna, 999)[1] for p in self.partes]
        topo = max(18, self.titulo.height) + 3 if item else 0
        texto = topo + sum(alturas) + 2 * max(0, len(alturas) - 1)
        self.altura = self.ALTURA_FOTO + (texto + 16 if texto else 0)

    def wrap(self, *_):
        return self.largura, self.altura

    def draw(self, altura=None):
        c, altura = self.canv, altura or self.altura
        c.saveState()
        contorno = c.beginPath()
        contorno.roundRect(0, 0, self.largura, altura, 8)
        c.clipPath(contorno, stroke=0)
        c.setFillColor(HexColor(d.FOTO))
        c.rect(0, altura - self.ALTURA_FOTO, self.largura, self.ALTURA_FOTO, stroke=0, fill=1)
        _imagem(c, self.foto, 0, altura - self.ALTURA_FOTO, self.largura, self.ALTURA_FOTO)
        c.restoreState()
        c.setStrokeColor(HexColor(d.LINHA))
        c.roundRect(0, 0, self.largura, altura, 8)
        y = altura - self.ALTURA_FOTO - 8
        if self.item:
            c.setFillColor(HexColor(d.SOL))
            c.circle(18, y - 9, 9, stroke=0, fill=1)
            c.setFillColor(HexColor(d.TINTA))
            c.setFont(SEMI, 10 if self.item["n"] < 100 else 8)
            c.drawCentredString(18, y - 12.5, str(self.item["n"]))
            self.titulo.drawOn(c, 33, y - 2 - self.titulo.height)
            y -= max(18, self.titulo.height) + 3
        for p in self.partes:
            p.drawOn(c, 9, y - p.height)
            y -= p.height + 2


class Fileira(Flowable):
    """Até dois cartões lado a lado, com a mesma altura."""

    def __init__(self, cartoes):
        super().__init__()
        self.cartoes = cartoes

    def wrap(self, *_):
        return LARGURA, max(c.altura for c in self.cartoes) + VAO

    def draw(self):
        altura = self.wrap()[1] - VAO
        for i, cartao in enumerate(self.cartoes):
            self.canv.saveState()
            self.canv.translate(i * (cartao.largura + VAO), VAO)
            cartao.canv = self.canv
            cartao.draw(altura)
            self.canv.restoreState()


def _faixa(rua):
    detalhe = f"  <font name='{NORMAL}' size='9' color='{d.SUAVE}'>· {escape(_limpo(rua['detalhe']))}</font>" if rua["detalhe"] else ""
    estilo = ParagraphStyle("rua", fontName=SEMI, fontSize=13, leading=16, textColor=HexColor(d.TINTA))
    t = _tabela([[Paragraph(escape(_limpo(rua["nome"])) + detalhe, estilo),
                  _p(d.plural(len(rua["itens"]), "problema", "problemas"), SEMI, 10, d.AZUL_ESCURO, alignment=2)]],
                [LARGURA - 80, 80], [
        ("BACKGROUND", (0, 0), (-1, -1), HexColor(d.CEU)), ("ROUNDEDCORNERS", [6] * 4),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (0, 0), 11),
        ("RIGHTPADDING", (-1, 0), (-1, 0), 11), ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7)])
    return t


def _fotos(doc):
    saida = []
    if doc["ruas"]:
        for rua in doc["ruas"]:
            cartoes = [Cartao(doc["fotos"][i["foto"]], i) for p in rua["itens"] for i in d.cartoes(p)]
            fileiras = [Fileira(cartoes[k:k + 2]) for k in range(0, len(cartoes), 2)]
            faixa = _faixa(rua)
            # a faixa da rua nunca fica sozinha no fim da página
            saida.append(CondPageBreak(faixa.wrap(LARGURA, 999)[1] + 8 + fileiras[0].wrap()[1]))
            saida += [faixa, Spacer(1, 8), *fileiras, Spacer(1, 6)]
        return saida
    legendas = doc["legendas"] + [""] * len(doc["fotos"])
    largura = LARGURA if len(doc["fotos"]) == 1 else LARGURA_CARTAO
    cartoes = [Cartao(f, legenda=legendas[k], largura=largura) for k, f in enumerate(doc["fotos"])]
    if len(cartoes) == 1:
        cartoes[0].ALTURA_FOTO, extra = 330, 130
        cartoes[0].altura += extra
    fileiras = [Fileira(cartoes[k:k + 2]) for k in range(0, len(cartoes), 2)]
    return [CondPageBreak(20 + fileiras[0].wrap()[1]), Secao("Registro fotográfico"), Spacer(1, 6), *fileiras]


# ---------- páginas ----------
def _faixa_do_topo(c):
    c.setFillColor(HexColor(d.AZUL))
    c.rect(0, PAGINA_A - 7.5, PAGINA_L, 7.5, stroke=0, fill=1)
    c.setFillColor(HexColor(d.SOL))
    c.rect(PAGINA_L - 135, PAGINA_A - 7.5, 135, 7.5, stroke=0, fill=1)


def _capa(c, _):
    c.saveState()
    _faixa_do_topo(c)
    c.restoreState()


def _demais(c, modelo):
    c.saveState()
    _faixa_do_topo(c)
    _logo(c, MARGEM, PAGINA_A - 45, 21)
    c.setFillColor(HexColor(d.TINTA))
    c.setFont(SEMI, 13)
    c.drawString(MARGEM + 28, PAGINA_A - 39, "Rua em Dia")
    c.setFillColor(HexColor(d.SUAVE))
    c.setFont(NORMAL, 9)
    c.drawRightString(PAGINA_L - MARGEM, PAGINA_A - 39, modelo.referencia)
    c.restoreState()


def _canvas_com_rodape(assinante):
    class ComRodape(Canvas):
        """Guarda as páginas para escrever "Página X de Y" no fim."""

        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.paginas = []

        def showPage(self):
            self.paginas.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            for n, estado in enumerate(self.paginas, 1):
                self.__dict__.update(estado)
                self.setStrokeColor(HexColor(d.LINHA))
                self.line(MARGEM, 40, PAGINA_L - MARGEM, 40)
                _logo(self, MARGEM, 17, 14)
                self.setFillColor(HexColor(d.SUAVE))
                self.setFont(NORMAL, 8.5)
                self.drawString(MARGEM + 20, 21, d.RODAPE)
                meio = assinante
                while pdfmetrics.stringWidth(meio, NORMAL, 8.5) > 260:
                    meio = meio[:-12] + "…" + meio[-11:]
                self.drawCentredString(PAGINA_L / 2 + 20, 21, meio)
                self.drawRightString(PAGINA_L - MARGEM, 21, f"Página {n} de {len(self.paginas)}")
                super().showPage()
            super().save()

    return ComRodape


def gerar_pdf(doc: dict) -> bytes:
    saida = io.BytesIO()
    pdf = BaseDocTemplate(saida, pagesize=A4, title=f"Solicitação - {doc['nome']}", author="Rua em Dia")
    pdf.referencia = " · ".join(x for x in ("Registro da solicitação", _limpo(doc["protocolo"]) and f"Protocolo {_limpo(doc['protocolo'])}") if x)

    def quadro(topo):
        return Frame(MARGEM, 52, LARGURA, PAGINA_A - 52 - topo, 0, 0, 0, 0)

    pdf.addPageTemplates([
        PageTemplate("capa", [quadro(30)], onPage=_capa),
        PageTemplate("demais", [quadro(62)], onPage=_demais),
    ])

    fluxo = [
        NextPageTemplate("demais"), Cabecalho(doc["protocolo"]), Spacer(1, 18),
        _p(d.TITULO, SEMI, 25, d.AZUL_ESCURO, 1.1),
        _p(f"{doc['destinatario']} · {doc['data_extenso']}", cor=d.SUAVE), Spacer(1, 14),
        _quadro(doc), Spacer(1, 14),
    ]
    paragrafos = [_p(x, spaceAfter=5) if x.strip() else Spacer(1, 7) for x in doc["texto"].split("\n")] if doc["texto"] else []
    if doc["ruas"]:
        fluxo += paragrafos + [
            Spacer(1, 8), _totais(doc), Spacer(1, 16), CondPageBreak(90), Secao("Resumo das ocorrências"), _resumo(doc),
            _assinatura(doc["nome"]), PageBreak(), *_fotos(doc),
        ]
    else:
        fluxo += [Secao("Descrição da demanda"), Spacer(1, 4), *paragrafos, _assinatura(doc["nome"]), Spacer(1, 18),
                  *_fotos(doc)]
    if doc["print"]:
        _, w, h = doc["print"]
        esc = min(240 / w, 360 / h)
        fluxo += [CondPageBreak(h * esc + 36), Secao("Registro no aplicativo"), Spacer(1, 6),
                  Cartao(doc["print"], largura=w * esc)]
        fluxo[-1].ALTURA_FOTO = fluxo[-1].altura = h * esc
    pdf.build(fluxo, canvasmaker=_canvas_com_rodape(_limpo(f"{doc['nome']} · {doc['data_curta']}")))
    return saida.getvalue()
