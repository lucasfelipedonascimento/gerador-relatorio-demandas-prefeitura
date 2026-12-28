# Modelos de IA

| Arquivo | O que faz | Origem | Licença |
|---|---|---|---|
| `buraco.onnx` | localiza buracos (também rachadura e bueiro, que o app ignora por falso alarme) | [SafeVixAI/pothole-detector-yolov8n](https://huggingface.co/SafeVixAI/pothole-detector-yolov8n) | publicado como MIT, mas os metadados do arquivo indicam **AGPL-3.0** (Ultralytics YOLOv8) |
| `cena.onnx` | parte visual do TinyCLIP-ViT-8M, reconhece lixo, entulho e mato alto | [wkcn/TinyCLIP](https://huggingface.co/wkcn/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M), convertido por [BitesBytesLab](https://huggingface.co/BitesBytesLab/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX) | MIT no modelo original |
| `rosto.onnx` | YuNet: acha rostos para borrar antes de a foto ser salva | [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (`face_detection_yunet_2023mar.onnx`) | MIT |
| `cena.json` | frases que definem cada categoria, já convertidas em vetores | gerado neste projeto | – |

Antes de um contrato com a prefeitura, resolva a licença do `buraco.onnx`: abrir o código,
comprar a licença da Ultralytics ou treinar outro detector.
