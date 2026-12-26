"""Gera a base compacta de endereços usada pelo mapeamento (GPS -> rua, bairro, CEP).

Fonte: CNEFE / Censo 2022 (IBGE). Baixe o zip do município em
https://ftp.ibge.gov.br/Cadastro_Nacional_de_Enderecos_para_Fins_Estatisticos/
  Censo_Demografico_2022/Arquivos_CNEFE/CSV/Municipio/25_PB/2507507_JOAO_PESSOA.zip

Uso:  python scripts/gerar_enderecos.py 2507507_JOAO_PESSOA.zip "João Pessoa" PB

Saída em public/dados/:
  enderecos.json  metadados e lista de ruas [nome, cep, bairro]
  enderecos.bin   pontos ordenados por latitude, 4 x uint16 little-endian:
                  lat, lon (deslocamento em 1e-5 grau), índice da rua, número (0 = s/n)
Nenhum dado de morador é incluído (o CNEFE também não os publica).
"""
import csv
import io
import json
import os
import struct
import sys
import zipfile

SAIDA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "dados")
MINUSCULAS = {"da", "das", "de", "do", "dos", "e"}
ROMANOS = {"I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XV", "XX", "XXIII"}
GRADE = 12  # em 1e-5 grau: um ponto por rua a cada ~13 m


def titulo(texto: str) -> str:
    palavras = []
    for i, p in enumerate(texto.split()):
        if p in ROMANOS:
            palavras.append(p)
        elif i and p.lower() in MINUSCULAS:
            palavras.append(p.lower())
        else:
            palavras.append(p.capitalize())
    return " ".join(palavras)


def main(caminho_zip: str, cidade: str, uf: str) -> None:
    with zipfile.ZipFile(caminho_zip) as z:
        nome = next(n for n in z.namelist() if n.lower().endswith(".csv"))
        bruto = z.read(nome)
    try:
        texto = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = bruto.decode("latin-1")

    ruas: dict[tuple, int] = {}
    pontos: dict[tuple, tuple] = {}
    for r in csv.DictReader(io.StringIO(texto), delimiter=";"):
        # níveis 1 e 2 = coordenada do próprio endereço; os demais são aproximações
        if r["NV_GEO_COORD"] not in ("1", "2"):
            continue
        rua = titulo(f"{r['NOM_TIPO_SEGLOGR']} {r['NOM_TITULO_SEGLOGR']} {r['NOM_SEGLOGR']}")
        cep = r["CEP"].zfill(8)
        chave = (rua, cep, titulo(r["DSC_LOCALIDADE"]))
        idx = ruas.setdefault(chave, len(ruas))
        lat, lon = round(float(r["LATITUDE"]) * 1e5), round(float(r["LONGITUDE"]) * 1e5)
        numero = int(r["NUM_ENDERECO"]) if r["NUM_ENDERECO"].isdigit() else 0
        numero = numero if numero < 65536 else 0
        celula = (idx, lat // GRADE, lon // GRADE)
        if celula not in pontos or (numero and not pontos[celula][3]):
            pontos[celula] = (lat, lon, idx, numero)

    lista = sorted(pontos.values())
    lat0, lon0 = min(p[0] for p in lista), min(p[1] for p in lista)
    assert len(ruas) < 65536 and max(p[0] for p in lista) - lat0 < 65536 and max(p[1] for p in lista) - lon0 < 65536

    os.makedirs(SAIDA, exist_ok=True)
    with open(os.path.join(SAIDA, "enderecos.bin"), "wb") as f:
        for lat, lon, idx, numero in lista:
            f.write(struct.pack("<4H", lat - lat0, lon - lon0, idx, numero))
    meta = {"cidade": cidade, "uf": uf, "fonte": "IBGE, CNEFE - Censo 2022", "lat0": lat0, "lon0": lon0,
            "ruas": [list(c) for c in ruas]}
    with open(os.path.join(SAIDA, "enderecos.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(lista)} pontos, {len(ruas)} ruas")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
