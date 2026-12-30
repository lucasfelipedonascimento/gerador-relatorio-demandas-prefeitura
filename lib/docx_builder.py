"""Monta o Word (.docx) com o mesmo conteúdo e o mesmo visual do PDF."""
import io

from docx import Document
from docx.enum.table import WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor
from PIL import Image, ImageOps

from lib import documento as d

Image.MAX_IMAGE_PIXELS = 60_000_000

# Barlow não vem instalada nos computadores; o Word usa Calibri
FONTE = "Calibri"
PAGINA_L, PAGINA_A, MARGEM = 595.3, 841.9, 36
LARGURA = PAGINA_L - 2 * MARGEM
VAO = 10


def preparar_imagem(blob: bytes, max_px: int, qualidade: int):
    """Corrige orientação, achata transparência, redimensiona e recomprime.

    Retorna (bytes_jpeg, largura_px, altura_px).
    """
    img = Image.open(io.BytesIO(blob))
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        fundo = Image.new("RGB", img.size, (255, 255, 255))
        fundo.paste(img, mask=img.split()[-1])
        img = fundo
    else:
        img = img.convert("RGB")
    img.thumbnail((max_px, max_px), Image.LANCZOS)
    saida = io.BytesIO()
    img.save(saida, "JPEG", quality=qualidade, optimize=True)
    return saida.getvalue(), img.width, img.height


# ---------- blocos básicos ----------
def _xml(nome, **atributos):
    el = OxmlElement(f"w:{nome}")
    for chave, valor in atributos.items():
        el.set(qn(f"w:{chave}"), str(valor))
    return el


def _inserir(pai, el, depois):
    """O esquema do Word exige ordem: põe `el` antes do primeiro dos elementos `depois`."""
    for filho in pai:
        if filho.tag in {qn(f"w:{n}") for n in depois}:
            filho.addprevious(el)
            return el
    pai.append(el)
    return el


def _fundo(cel, cor):
    tcPr = cel._tc.get_or_add_tcPr()
    _inserir(tcPr, _xml("shd", val="clear", color="auto", fill=cor[1:]),
             ("noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"))


def _bordas(cel, cor, lados=("top", "left", "bottom", "right")):
    tcPr = cel._tc.get_or_add_tcPr()
    bordas = tcPr.find(qn("w:tcBorders"))
    if bordas is None:
        bordas = _inserir(tcPr, _xml("tcBorders"),
                          ("shd", "noWrap", "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark"))
    for lado in ("top", "left", "bottom", "right"):
        if lado in lados:
            bordas.append(_xml(lado, val="single", sz=6, space=0, color=cor[1:]))


def _margens(tabela, cima=0, lado=0, baixo=0):
    mar = _xml("tblCellMar")
    for nome, valor in (("top", cima), ("left", lado), ("bottom", baixo), ("right", lado)):
        mar.append(_xml(nome, w=int(valor * 20), type="dxa"))
    _inserir(tabela._tbl.tblPr, mar, ("tblLook", "tblCaption", "tblDescription"))


def _tabela(onde, linhas, larguras, margens=(0, 0, 0), recuo=0):
    """Tabela sem bordas, de larguras fixas (em pontos)."""
    if onde.__class__.__name__ in ("_Header", "_Footer"):
        t = onde.add_table(linhas, len(larguras), Pt(sum(larguras)))
    else:
        t = onde.add_table(linhas, len(larguras))
    t.autofit = False
    t.alignment = WD_TABLE_ALIGNMENT.LEFT
    for coluna, largura in zip(t.columns, larguras):
        coluna.width = Pt(largura)
    for linha in t.rows:
        for cel, largura in zip(linha.cells, larguras):
            cel.width = Pt(largura)
    _inserir(t._tbl.tblPr, _xml("tblInd", w=int(recuo * 20), type="dxa"),
             ("tblBorders", "shd", "tblLayout", "tblCellMar", "tblLook"))
    _margens(t, *margens)
    return t


def _sem_quebra(linha, cabecalho=False):
    trPr = linha._tr.get_or_add_trPr()
    trPr.append(_xml("cantSplit"))
    if cabecalho:
        trPr.append(_xml("tblHeader"))


def _texto(par, texto, tam=10.5, cor=d.TINTA, negrito=False):
    run = par.add_run(texto)
    run.font.size = Pt(tam)
    run.font.color.rgb = RGBColor.from_string(cor[1:].upper())
    run.bold = negrito
    return run


def _par(onde, texto="", tam=10.5, cor=d.TINTA, negrito=False, antes=0, depois=0,
         alinhar=None, junto=False, primeiro=False):
    """Parágrafo novo, ou o primeiro (já existente) de uma célula."""
    p = onde.paragraphs[0] if primeiro else onde.add_paragraph()
    f = p.paragraph_format
    f.space_before, f.space_after, f.line_spacing = Pt(antes), Pt(depois), 1.0
    f.keep_with_next = junto
    if alinhar is not None:
        p.alignment = alinhar
    if texto:
        _texto(p, texto, tam, cor, negrito)
    return p


def _espaco(onde, altura):
    p = _par(onde)
    p.paragraph_format.line_spacing = Pt(max(1, altura))
    p.add_run().font.size = Pt(1)
    return p


def _imagem(par, foto, max_l, max_a):
    blob, w, h = foto
    esc = min(max_l / w, max_a / h)
    par.add_run().add_picture(io.BytesIO(blob), width=Pt(w * esc), height=Pt(h * esc))


def _campo(par, instrucao):
    for tipo in ("begin", None, "end"):
        run = _texto(par, "", 8.5, d.SUAVE)
        if tipo:
            run._r.append(_xml("fldChar", fldCharType=tipo))
        else:
            instr = _xml("instrText")
            instr.text = instrucao
            run._r.append(instr)


# ---------- cabeçalho e rodapé ----------
def _faixa_do_topo(cabecalho):
    t = _tabela(cabecalho, 1, [PAGINA_L - 135, 135], recuo=-MARGEM)
    for cel, cor in zip(t.rows[0].cells, (d.AZUL, d.SOL)):
        _fundo(cel, cor)
        _espaco_na_celula(cel)
    t.rows[0].height, t.rows[0].height_rule = Pt(7.5), WD_ROW_HEIGHT_RULE.EXACTLY


def _espaco_na_celula(cel):
    p = _par(cel, primeiro=True)
    p.paragraph_format.line_spacing = Pt(1)


def _paginas(secao, doc):
    secao.page_width, secao.page_height = Pt(PAGINA_L), Pt(PAGINA_A)
    secao.left_margin = secao.right_margin = Pt(MARGEM)
    secao.top_margin, secao.bottom_margin = Pt(30), Pt(52)
    secao.header_distance, secao.footer_distance = Pt(0), Pt(16)
    secao.different_first_page_header_footer = True

    capa = secao.first_page_header
    _faixa_do_topo(capa)
    capa.paragraphs[0]._p.getparent().remove(capa.paragraphs[0]._p)
    _espaco(capa, 1)

    demais = secao.header
    _faixa_do_topo(demais)
    demais.paragraphs[0]._p.getparent().remove(demais.paragraphs[0]._p)
    _espaco(demais, 14)
    t = _tabela(demais, 1, [34, 112, LARGURA - 146])
    a, b, c = t.rows[0].cells
    _par(a, primeiro=True).add_run().add_picture(d.LOGO, width=Pt(21))
    _par(b, "Rua em Dia", 13, negrito=True, antes=3, primeiro=True)
    referencia = "Registro da solicitação" + (f" · Protocolo {doc['protocolo']}" if doc["protocolo"] else "")
    _par(c, referencia, 9, d.SUAVE, antes=6, alinhar=WD_ALIGN_PARAGRAPH.RIGHT, primeiro=True)
    _espaco(demais, 10)

    for rodape in (secao.first_page_footer, secao.footer):
        larguras = [26, 130, LARGURA - 236, 80]
        t = _tabela(rodape, 1, larguras)
        celulas = t.rows[0].cells
        for cel in celulas:
            _bordas(cel, d.LINHA, ("top",))
        _par(celulas[0], antes=5, primeiro=True).add_run().add_picture(d.LOGO, width=Pt(14))
        _par(celulas[1], d.RODAPE, 8.5, d.SUAVE, antes=7, primeiro=True)
        _par(celulas[2], f"{doc['nome']} · {doc['data_curta']}", 8.5, d.SUAVE, antes=7,
             alinhar=WD_ALIGN_PARAGRAPH.CENTER, primeiro=True)
        p = _par(celulas[3], "Página ", 8.5, d.SUAVE, antes=7, alinhar=WD_ALIGN_PARAGRAPH.RIGHT, primeiro=True)
        _campo(p, "PAGE")
        _texto(p, " de ", 8.5, d.SUAVE)
        _campo(p, "NUMPAGES")
        rodape.paragraphs[0]._p.getparent().remove(rodape.paragraphs[0]._p)
        _espaco(rodape, 1)


# ---------- capa ----------
def _marca(word, doc):
    protocolo = doc["protocolo"]
    larguras = [54, LARGURA - 54 - 160, 160]
    t = _tabela(word, 1, larguras)
    a, b, c = t.rows[0].cells
    _par(a, primeiro=True).add_run().add_picture(d.LOGO, width=Pt(39))
    _par(b, "Rua em Dia", 20, negrito=True, antes=1, primeiro=True)
    _par(b, d.LEMA, 9, d.SUAVE)
    if protocolo:
        _bordas(c, d.LINHA)
        _par(c, "  PROTOCOLO", 7.5, d.SUAVE, True, antes=4, primeiro=True)
        _par(c, f"  {protocolo}", 12, negrito=True, depois=4)


def _quadro(word, doc):
    linhas = d.campos(doc)
    t = _tabela(word, len(linhas), [LARGURA / 3] * 3, (5, 9, 5))
    for y, linha in enumerate(linhas):
        x = 0
        _sem_quebra(t.rows[y])
        for rotulo, valor, colunas in linha:
            cel = t.cell(y, x)
            if colunas > 1:
                cel = cel.merge(t.cell(y, x + colunas - 1))
            _par(cel, rotulo.upper(), 7.5, d.SUAVE, True, primeiro=True)
            _par(cel, valor, 10.5, negrito=True)
            _fundo(cel, d.FUNDO)
            x += colunas


def _totais(word, doc):
    largura = (LARGURA - 2 * VAO) / 3
    t = _tabela(word, 1, [largura, VAO, largura, VAO, largura], (5, 0, 7))
    for cel, (valor, rotulo) in zip(t.rows[0].cells[::2], d.totais(doc)):
        _fundo(cel, d.AZUL_ESCURO)
        p = _par(cel, valor, 21, d.SOL, True, primeiro=True)
        p.paragraph_format.left_indent = Pt(11)
        _par(cel, rotulo, 9, "#ffffff").paragraph_format.left_indent = Pt(11)


def _secao(word, titulo):
    p = _par(word, titulo, 14, d.AZUL_ESCURO, True, antes=4, depois=6, junto=True)
    borda = _xml("pBdr")
    borda.append(_xml("bottom", val="single", sz=6, space=3, color=d.LINHA[1:]))
    _inserir(p._p.get_or_add_pPr(), borda,
             ("shd", "tabs", "suppressAutoHyphens", "spacing", "ind", "jc", "rPr", "sectPr", "pPrChange"))


def _resumo(word, doc):
    larguras = [26, (LARGURA - 66) * 0.46, (LARGURA - 66) * 0.54, 40]
    t = _tabela(word, len(doc["itens"]) + 1, larguras, (4, 3, 4))
    linhas = [("Nº", "Problema", "Local", "Foto")]
    linhas += [(str(i["n"]), d.tipo_no_resumo(i), i["local"], d.numeros_das_fotos(i)) for i in doc["itens"]]
    for y, (linha, valores) in enumerate(zip(t.rows, linhas)):
        _sem_quebra(linha, cabecalho=y == 0)
        for x, (cel, valor) in enumerate(zip(linha.cells, valores)):
            _bordas(cel, d.LINHA, ("bottom",))
            _par(cel, valor, 10, d.SUAVE if y == 0 or x == 3 else d.TINTA, y == 0 or x == 0,
                 alinhar=WD_ALIGN_PARAGRAPH.RIGHT if x == 3 else None, primeiro=True)


def _assinatura(word, nome):
    _espaco(word, 36).paragraph_format.keep_with_next = True
    p = _par(word, nome, antes=6, alinhar=WD_ALIGN_PARAGRAPH.CENTER)
    recuo = Pt((LARGURA - 240) / 2)
    p.paragraph_format.left_indent = p.paragraph_format.right_indent = recuo
    borda = _xml("pBdr")
    borda.append(_xml("top", val="single", sz=6, space=4, color=d.TINTA[1:]))
    _inserir(p._p.get_or_add_pPr(), borda,
             ("shd", "tabs", "suppressAutoHyphens", "spacing", "ind", "jc", "rPr", "sectPr", "pPrChange"))


# ---------- fotos ----------
def _cartao(cel, foto, item=None, legenda="", altura=200):
    largura = cel.width.pt
    _bordas(cel, d.LINHA)
    p = _par(cel, alinhar=WD_ALIGN_PARAGRAPH.CENTER, primeiro=True, junto=True)
    _imagem(p, foto, largura - 4, altura)
    textos = []
    if item:
        p = _par(cel, f" {item['n']} ", 11, negrito=True, antes=6)
        marca = _xml("shd", val="clear", color="auto", fill=d.SOL[1:])
        _inserir(p.runs[0]._r.get_or_add_rPr(), marca, ("fitText", "vertAlign", "cs", "em", "lang"))
        _texto(p, f"  {item['tipo']}", 12, negrito=True)
        textos.append(p)
        textos.append(_par(cel, item["onde"], 10, negrito=True, antes=2))
        if item["gravidade"]:
            textos.append(_par(cel, item["gravidade"], 9, d.ALERTA, True, antes=1))
        detalhe = " · ".join(x for x in (item["quando"], f"já registrado em {item['anterior']}" if item["anterior"] else "", item["coord"] if item["rua"] else "") if x)
        if detalhe:
            textos.append(_par(cel, detalhe, 8.5, d.SUAVE, antes=1))
        if item["obs"]:
            textos.append(_par(cel, f"Obs.: {item['obs']}", 8.5, antes=1))
    elif legenda:
        textos.append(_par(cel, legenda, 9, antes=4, alinhar=WD_ALIGN_PARAGRAPH.CENTER))
    for p in textos:
        p.paragraph_format.left_indent = p.paragraph_format.right_indent = Pt(8)
    if textos:
        textos[-1].paragraph_format.space_after = Pt(8)


def _grade(word, cartoes, faixa=None):
    """Cartões em duas colunas. A faixa da rua é a primeira linha e se repete se virar a página."""
    largura = (LARGURA - VAO) / 2
    fileiras = (len(cartoes) + 1) // 2
    inicio = 1 if faixa else 0
    t = _tabela(word, inicio + 2 * fileiras - 1, [largura, VAO, largura])
    for k, linha in enumerate(t.rows):
        _sem_quebra(linha, cabecalho=bool(faixa) and k == 0)
    if faixa:
        cel = t.cell(0, 0).merge(t.cell(0, 2))
        _fundo(cel, d.CEU)
        p = _par(cel, f"  {faixa['nome']}", 13, negrito=True, antes=5, depois=5, junto=True, primeiro=True)
        if faixa["detalhe"]:
            _texto(p, f"  · {faixa['detalhe']}", 9, d.SUAVE)
        _texto(p, f"   |   {d.plural(len(faixa['itens']), 'problema', 'problemas')}", 9, d.AZUL_ESCURO, True)
    for k in range(inicio, len(t.rows)):
        indice = k - inicio
        if indice % 2:  # linha de respiro entre fileiras
            for cel in t.rows[k].cells:
                _espaco_na_celula(cel)
            t.rows[k].height, t.rows[k].height_rule = Pt(VAO), WD_ROW_HEIGHT_RULE.EXACTLY
            continue
        for coluna, cartao in enumerate(cartoes[indice:indice + 2]):
            cartao(t.cell(k, coluna * 2))


def _fotos(word, doc):
    if doc["ruas"]:
        for rua in doc["ruas"]:
            _grade(word, [lambda c, i=i: _cartao(c, doc["fotos"][i["foto"]], i)
                          for p in rua["itens"] for i in d.cartoes(p)], rua)
            _espaco(word, 12)
        return
    _secao(word, "Registro fotográfico")
    legendas = doc["legendas"] + [""] * len(doc["fotos"])
    if len(doc["fotos"]) == 1:
        t = _tabela(word, 1, [LARGURA])
        _sem_quebra(t.rows[0])
        _cartao(t.cell(0, 0), doc["fotos"][0], legenda=legendas[0], altura=330)
    else:
        _grade(word, [lambda c, k=k: _cartao(c, doc["fotos"][k], legenda=legendas[k])
                      for k in range(len(doc["fotos"]))])
    _espaco(word, 12)


def gerar_docx(doc: dict) -> bytes:
    """`doc` vem de lib.documento.montar."""
    word = Document()
    normal = word.styles["Normal"]
    normal.font.name, normal.font.size = FONTE, Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), FONTE)
    _paginas(word.sections[0], doc)

    _marca(word, doc)
    _par(word, d.TITULO, 25, d.AZUL_ESCURO, True, antes=16)
    _par(word, f"{doc['destinatario']} · {doc['data_extenso']}", cor=d.SUAVE, depois=12)
    _quadro(word, doc)
    _espaco(word, 12)

    def texto():
        for linha in (doc["texto"].split("\n") if doc["texto"] else []):
            _par(word, linha, depois=4)

    if doc["ruas"]:
        texto()
        _espaco(word, 6)
        _totais(word, doc)
        _espaco(word, 14)
        _secao(word, "Resumo das ocorrências")
        _resumo(word, doc)
        _assinatura(word, doc["nome"])
        _par(word).add_run().add_break(WD_BREAK.PAGE)
        _fotos(word, doc)
    else:
        _secao(word, "Descrição da demanda")
        texto()
        _assinatura(word, doc["nome"])
        _espaco(word, 18)
        _fotos(word, doc)
    if doc["print"]:
        _secao(word, "Registro no aplicativo")
        _imagem(_par(word), doc["print"], 240, 360)
    word.core_properties.title = f"Solicitação - {doc['nome']}"
    word.core_properties.author = "Rua em Dia"
    saida = io.BytesIO()
    word.save(saida)
    return saida.getvalue()
