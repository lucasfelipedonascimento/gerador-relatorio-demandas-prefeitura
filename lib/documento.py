"""O conteúdo do documento e o visual comum ao Word e ao PDF."""
import json
import os
import unicodedata
from datetime import datetime, timedelta, timezone

from lib.validators import limpar_texto

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = os.path.join(ROOT, "assets", "logo.png")

AZUL, AZUL_ESCURO, TINTA, SOL = "#1546d6", "#0b2f9e", "#0c1a3a", "#ffb81c"
CEU, SUAVE, LINHA, FUNDO, FOTO = "#dbe7ff", "#47557a", "#cfdaf0", "#f3f6fc", "#e6ebf5"
ALERTA = "#b3261e"

LEMA = "Zeladoria urbana registrada por cidadãos"
TITULO = "Solicitação de providências"
# quem cuida do trecho; envios sem o campo (apps antigos) vão para a prefeitura
DESTINATARIOS = {
    "mun": "À Prefeitura Municipal de João Pessoa",
    "dnit": "Ao Departamento Nacional de Infraestrutura de Transportes (DNIT)",
    "der": "Ao Departamento de Estradas de Rodagem da Paraíba (DER-PB)",
}
RODAPE = "Gerado com o Rua em Dia"
_MESES = ("janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
          "agosto", "setembro", "outubro", "novembro", "dezembro")


def _sem_acento(s: str) -> str:
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def _numero(valor, limite):
    ok = isinstance(valor, (int, float)) and not isinstance(valor, bool)
    return valor if ok and -limite <= valor <= limite else None


def ler_ocorrencias(bruto: str, total: int) -> list[dict]:
    """Os registros do mapeamento, um por foto. Lista vazia se o envio não vier ou não conferir.

    Fotos seguidas com o mesmo `problema` são do mesmo problema.
    """
    try:
        itens = json.loads(bruto or "")
    except (ValueError, RecursionError):
        return []
    if not isinstance(itens, list) or len(itens) != total or not all(isinstance(i, dict) for i in itens):
        return []
    saida = []
    for i in itens:
        def texto(chave, maximo):
            return limpar_texto(str(i.get(chave) or ""))[:maximo]
        saida.append({
            "tipo": texto("tipo", 80) or "Problema",
            "rua": texto("rua", 120),
            "numero": texto("numero", 10).lstrip("0"),
            "bairro": texto("bairro", 100),
            "cep": texto("cep", 9).replace("-", ""),
            "quando": texto("quando", 10),
            "anterior": texto("anterior", 10),
            "lat": _numero(i.get("lat"), 90),
            "lon": _numero(i.get("lon"), 180),
            "obs": texto("obs", 300),
            "gravidade": texto("gravidade", 60),
            "problema": _numero(i.get("problema"), 1000),
        })
    return saida


def tipo_no_resumo(item: dict) -> str:
    g = item["gravidade"]
    return f"{item['tipo']} ({g.replace(' · ', ', ').lower()})" if g else item["tipo"]


def agrupar_por_rua(itens: list[dict]) -> list[dict]:
    """Um bloco por rua, na ordem das fotos; `n` numera os problemas e `fotos` diz quais são as de cada um."""
    problemas: list[dict] = []
    for foto, item in enumerate(itens):
        chave = item.get("problema")
        if problemas and chave is not None and problemas[-1].get("problema") == chave:
            problemas[-1]["fotos"].append(foto)
        else:
            problemas.append({**item, "fotos": [foto]})

    grupos: dict[str, list[dict]] = {}
    for n, item in enumerate(problemas, 1):
        coord = f"{item['lat']:.5f}, {item['lon']:.5f}" if item["lat"] is not None and item["lon"] is not None else ""
        if not item["rua"]:
            onde = f"Coordenadas {coord}" if coord else "Local não informado"
        elif item["numero"]:
            onde = f"Próximo ao nº {item['numero']}"
        else:
            onde = item["rua"]
        chave = _sem_acento(f"{item['rua']}|{item['bairro']}")
        grupos.setdefault(chave, []).append({**item, "n": n, "onde": onde, "coord": coord})

    ruas = []
    for grupo in grupos.values():
        # o IBGE não tem acentos: se algum registro já veio com a grafia correta, usa essa
        ref = next((i for i in grupo if not i["rua"].isascii()), grupo[0])
        ceps = list(dict.fromkeys(f"{i['cep'][:5]}-{i['cep'][5:]}" for i in grupo if len(i["cep"]) == 8))
        cep = f"{'CEPs' if len(ceps) > 1 else 'CEP'} {' e '.join(ceps)}" if ceps else ""
        nome = ref["rua"] or "Sem rua identificada"
        for i in grupo:
            i["local"] = f"{nome}, nº {i['numero']}" if i["rua"] and i["numero"] else nome
        ruas.append({"nome": nome, "detalhe": ", ".join(p for p in (cep, ref["bairro"]) if p), "itens": grupo})
    return ruas


def numeros_das_fotos(item: dict) -> str:
    """"3", ou "3–5" quando o problema tem várias (são sempre seguidas)."""
    primeira, ultima = item["fotos"][0] + 1, item["fotos"][-1] + 1
    return str(primeira) if primeira == ultima else f"{primeira}–{ultima}"


def cartoes(item: dict) -> list[dict]:
    """Um cartão por foto; do segundo em diante, sem repetir os dados do problema."""
    mais = {"onde": f"Mais uma foto do problema {item['n']}",
            "gravidade": "", "quando": "", "anterior": "", "coord": "", "obs": ""}
    return [{**item, **(mais if k else {}), "foto": f} for k, f in enumerate(item["fotos"])]


def plural(n: int, um: str, varios: str) -> str:
    return f"{n} {um if n == 1 else varios}"


def montar(dados: dict, fotos: list, print_app=None, legendas=(), abertura="", ocorrencias=(), orgao="mun") -> dict:
    """Tudo o que o Word e o PDF mostram.

    dados       : dict já validado (regiao, nome, cpf, ...)
    fotos       : lista de (bytes_jpeg, w_px, h_px)
    print_app   : (bytes_jpeg, w_px, h_px) ou None
    legendas    : texto sob cada foto (preenchimento sem mapear)
    ocorrencias : registros do mapeamento, um por foto; com eles o documento ganha
                  resumo e um cartão por problema, e a `abertura` substitui a demanda
    """
    hoje = datetime.now(timezone(timedelta(hours=-3)))
    ruas = agrupar_por_rua(list(ocorrencias))
    solicitante = ("Cidadão(ã)" if dados.get("solicitante") == "cidadao"
                   else f"Conselheiro de Participação Popular - {dados.get('regiao', '')}")
    itens = [i for r in ruas for i in r["itens"]]
    return {
        **dados,
        "solicitante": solicitante,
        "destinatario": DESTINATARIOS.get(orgao, DESTINATARIOS["mun"]),
        "data_extenso": f"{hoje.day} de {_MESES[hoje.month - 1]} de {hoje.year}",
        "data_curta": hoje.strftime("%d/%m/%Y"),
        "texto": abertura if ruas else dados["demanda"],
        "ruas": ruas,
        "itens": sorted(itens, key=lambda i: i["n"]),
        "fotos": fotos,
        "legendas": list(legendas),
        "print": print_app,
    }


def campos(doc: dict) -> list[list[tuple[str, str, int]]]:
    """Quadro do solicitante: linhas de (rótulo, valor, colunas ocupadas de 3)."""
    return [
        [("Nome", doc["nome"], 2), ("Solicitante", doc["solicitante"], 1)],
        [("CPF", doc["cpf"], 1), ("Telefone / WhatsApp", doc["telefone"], 1), ("CEP", doc["cep"], 1)],
        [("Endereço", doc["endereco"], 2), ("Bairro", doc["bairro"], 1)],
    ]


def totais(doc: dict) -> list[tuple[str, str]]:
    n, r, f = len(doc["itens"]), len(doc["ruas"]), len(doc["fotos"])
    return [
        (str(n), "problema registrado" if n == 1 else "problemas registrados"),
        (str(r), "rua" if r == 1 else "ruas"),
        (str(f), "foto anexa" if f == 1 else "fotos anexas"),
    ]
