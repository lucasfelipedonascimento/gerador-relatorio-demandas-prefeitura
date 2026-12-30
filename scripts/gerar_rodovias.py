"""Gera o traçado das rodovias federais e estaduais (GPS -> quem cuida do trecho).

Fonte: OpenStreetMap (licença ODbL, © colaboradores do OpenStreetMap). Baixe em https://overpass-api.de/api/interpreter:
  [out:json];area["name"="João Pessoa"]["admin_level"="8"]->.c;
  way(area.c)["highway"]["ref"~"(BR|PB)[- ]?[0-9]"];out geom tags;

Uso:  python scripts/gerar_rodovias.py rodovias.json

Regra: código BR é do DNIT. Código PB só é do DER-PB onde o mapa chama a via de rodovia; avenida ou rua com nome
urbano fica com a prefeitura (não entra no arquivo). Grava a mesma saída no site e no app.
"""
import json
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDAS = [os.path.join(RAIZ, "public", "dados", "rodovias.json"), os.path.join(RAIZ, "mobile", "src", "rodovias.json")]


def main(caminho: str) -> None:
    with open(caminho, encoding="utf-8") as f:
        vias = json.load(f)["elements"]
    trechos = []
    for via in vias:
        ref, nome = via["tags"]["ref"], via["tags"].get("name", "")
        federal = re.search(r"BR[- ]?\d+", ref)
        if not federal and "Rodovia" not in nome:
            continue
        trechos.append({
            "o": "dnit" if federal else "der",
            "r": (federal or re.search(r"PB[- ]?\d+", ref)).group(),
            "p": [[round(g["lat"], 5), round(g["lon"], 5)] for g in via["geometry"]],
        })
    for saida in SAIDAS:
        with open(saida, "w", encoding="utf-8") as f:
            json.dump({"fonte": "© colaboradores do OpenStreetMap (ODbL)", "trechos": trechos}, f,
                      ensure_ascii=False, separators=(",", ":"))
    print(len(trechos), "trechos,", os.path.getsize(SAIDAS[0]), "bytes")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
