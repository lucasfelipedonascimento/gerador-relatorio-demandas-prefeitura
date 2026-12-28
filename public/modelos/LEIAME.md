# Modelos de IA

| Arquivo | O que faz | Origem | Licença |
|---|---|---|---|
| `vias.onnx` | localiza buracos e, em caráter **experimental**, rachaduras | D-FINE nano treinado neste projeto com o RDD2022 Japão (D00, D10, D20, D40) e o [Urban-Anomaly](https://zenodo.org/records/21724346) | modelo base Apache 2.0; fotos com licença a confirmar (ver abaixo) |
| `cidade.onnx` | **experimental**: pichação e placa de trânsito danificada | D-FINE nano treinado neste projeto com o Urban-Anomaly | modelo base Apache 2.0; fotos com licença a confirmar (ver abaixo) |
| `cena.onnx` | parte visual do TinyCLIP-ViT-8M, reconhece lixo, entulho e mato alto | [wkcn/TinyCLIP](https://huggingface.co/wkcn/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M), convertido por [BitesBytesLab](https://huggingface.co/BitesBytesLab/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX) | MIT no modelo original |
| `faixa.onnx` | **experimental**: localiza faixa de pedestre apagada | D-FINE nano treinado neste projeto (pasta `treino-rua-em-dia`, fora do repositório) com a classe D43 do [RDD2022 Japão](https://figshare.com/articles/dataset/RDD2022_-_The_multi-national_Road_Damage_Dataset_released_through_CRDDC_2022/21431547) | modelo base Apache 2.0; fotos: os autores informam CC BY-SA 4.0 para a versão de 2018, o FigShare não informa a de 2022 (confirmar antes de publicar) |
| `rosto.onnx` | YuNet: acha rostos para borrar antes de a foto ser salva | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (`face_detection_yunet_2023mar.onnx`) | MIT |
| `cena.json` | frases que definem cada categoria, já convertidas em vetores | gerado neste projeto | – |

**Antes de publicar**, confirme as licenças das fotos de treino:
- o Urban-Anomaly declara CC BY 4.0, mas há fotos com marca do Google Street View e de bancos de
  imagem, que o autor do conjunto talvez não pudesse redistribuir;
- o FigShare não informa a licença da versão 2022 do RDD.
